"""
Worker Lambda Function

Processes enrichment tasks from SQS queue:
1. Parse SQS message with task details
2. Execute enrichment (Raven research or AI Text generation)
3. Update task status in DynamoDB
4. Write enriched results to Neon PostgreSQL (list_rows.data JSONB)
5. Send WebSocket notifications to connected clients
6. Handle errors and retries
"""

import json
import logging
import asyncio
from typing import Dict, Any, List
from datetime import datetime
from decimal import Decimal

import boto3

from services.enrichment_service import EnrichmentService
from services.database_service import PostgresService
from services.notification_service import NotificationService
from services.task_manager import TaskManager
from services.api_key_service import ApiKeyService
from utils.errors import EnrichmentError, DatabaseError, QueueError, RateLimitError
from utils.constants import get_config

# Configure logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)


def _json_default(obj: Any) -> Any:
    if isinstance(obj, Decimal):
        if obj == obj.to_integral_value():
            return int(obj)
        return float(obj)
    raise TypeError(f"Object of type {type(obj).__name__} is not JSON serializable")


def _get_int_config(key: str, default: int) -> int:
    raw = get_config(key)
    if raw is None:
        return default
    try:
        return int(raw)
    except Exception:
        return default


def lambda_handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    """
    SQS batch handler for enrichment tasks
    
    Args:
        event: SQS event with Records array
        context: Lambda context
        
    Returns:
        Batch item failures for partial batch handling
    """
    
    request_id = context.aws_request_id
    record_count = len(event.get('Records', []))
    
    logger.info(f"[{request_id}] Worker Lambda started - Processing {record_count} SQS messages")
    
    # Run async handler
    return asyncio.run(process_batch(event, request_id))


async def process_batch(event: Dict[str, Any], request_id: str) -> Dict[str, Any]:
    """
    Process batch of SQS messages asynchronously
    
    Returns:
        batchItemFailures for SQS partial batch handling
    """
    
    records = event.get('Records', [])
    batch_item_failures = []
    
    # Initialize services (shared across batch for connection reuse)
    enrichment_service = EnrichmentService()
    postgres_service = PostgresService()
    notification_service = NotificationService()
    task_manager = TaskManager()
    api_key_service = ApiKeyService()
    sqs_client = boto3.client('sqs')
    
    # Process each task
    for record in records:
        message_id = record['messageId']
        receipt_handle = record['receiptHandle']
        
        try:
            # Parse SQS message
            task_data = json.loads(record['body'])
            job_id = task_data['jobId']
            task_id = task_data['taskId']
            
            logger.info(f"[{request_id}] Processing task {task_id} for job {job_id}")
            
            # Process the task
            outcome = await process_task(
                task_data=task_data,
                enrichment_service=enrichment_service,
                postgres_service=postgres_service,
                notification_service=notification_service,
                task_manager=task_manager,
                api_key_service=api_key_service,
                sqs_client=sqs_client,
                request_id=request_id
            )

            if outcome == 'completed':
                logger.info(f"[{request_id}] Task {task_id} completed successfully")
            elif outcome == 'rate_limited_requeued':
                logger.info(f"[{request_id}] Task {task_id} rate-limited and requeued")
            elif outcome == 'rate_limited_failed':
                logger.info(f"[{request_id}] Task {task_id} rate-limited and failed fast")
            else:
                logger.info(f"[{request_id}] Task {task_id} finished with outcome={outcome}")
            
        except Exception as e:
            logger.error(f"[{request_id}] Task processing failed for message {message_id}: {str(e)}", exc_info=True)
            
            # Add to batch item failures for retry
            batch_item_failures.append({
                'itemIdentifier': message_id
            })
    
    # Cleanup services
    await cleanup_services(postgres_service, notification_service)
    
    # Return failures for SQS retry handling
    if batch_item_failures:
        logger.warning(f"[{request_id}] Batch completed with {len(batch_item_failures)} failures")
        return {'batchItemFailures': batch_item_failures}
    
    logger.info(f"[{request_id}] Batch completed successfully - all {len(records)} tasks processed")
    return {'batchItemFailures': []}


async def process_task(
    task_data: Dict[str, Any],
    enrichment_service: EnrichmentService,
    postgres_service: PostgresService,
    notification_service: NotificationService,
    task_manager: TaskManager,
    api_key_service: ApiKeyService,
    sqs_client: Any,
    request_id: str
) -> str:
    """
    Process a single enrichment task
    
    Args:
        task_data: Task data from SQS message
        enrichment_service: Service for executing enrichments
        postgres_service: Service for writing to PostgreSQL
        notification_service: Service for WebSocket notifications
        task_manager: Service for updating task status in DynamoDB
        request_id: Lambda request ID
    """
    
    job_id = task_data['jobId']
    task_id = task_data['taskId']
    task_type = task_data['taskType']
    row_id = task_data['rowId']
    list_id = task_data['listId']
    column_key = task_data['columnKey']
    payload = task_data['payload']
    ai_config = task_data.get('aiConfig', {})  # AI configuration with provider, models, and user API key
    
    start_time = datetime.utcnow()
    
    try:
        # 1. Update task status to 'processing'
        await task_manager.update_task_status(
            task_id=task_id,
            job_id=job_id,
            status='processing',
            metadata={
                'startedAt': start_time.isoformat(),
                'workerId': request_id
            }
        )
        
        # Notify via WebSocket that task started
        await notification_service.send_task_started(job_id, task_id)
        
        logger.info(f"[{request_id}] Executing {task_type} enrichment for task {task_id}")
        
        # 2. Execute enrichment based on task type with AI config
        result = await enrichment_service.execute_enrichment(
            task_type=task_type,
            payload=payload,
            ai_config=ai_config,
            task_id=task_id
        )
        
        enriched_value = result.get('answer', '')

        # Only research-style tasks return sources.
        # String-only tasks should store a plain string in Postgres and omit sources
        # in DynamoDB + WebSocket payloads.
        sources = result.get('search_result', {}).get('results', [])
        if task_type in ('aitext', 'scrape_answer'):
            sources = None
        
        execution_time = (datetime.utcnow() - start_time).total_seconds()
        execution_time_decimal = Decimal(str(execution_time))
        logger.info(f"[{request_id}] Enrichment completed in {execution_time:.2f}s - value length: {len(str(enriched_value))}")
        
        # 3. Write enriched result to PostgreSQL (list_rows.data JSONB)
        write_success = await postgres_service.write_enriched_result(
            list_id=list_id,
            row_id=row_id,
            column_key=column_key,
            enriched_value=enriched_value,
            sources=sources
        )
        
        if not write_success:
            raise DatabaseError("Failed to write enriched result to PostgreSQL")
        
        logger.info(f"[{request_id}] Result written to PostgreSQL for row {row_id}")
        
        # 4. Update task status to 'completed' in DynamoDB
        # Note: TaskManager will set completedAt automatically for completed/failed statuses
        await task_manager.update_task_status(
            task_id=task_id,
            job_id=job_id,
            status='completed',
            result={
                'value': enriched_value,
                **({'sources': sources} if sources is not None else {}),
                'executionTimeSeconds': execution_time_decimal
            },
            metadata={
                'executionTimeSeconds': execution_time_decimal
            }
        )
        
        # 5. Increment job counters
        await task_manager.increment_job_completed(job_id)
        
        # 6. Send WebSocket notification
        await notification_service.send_task_completed(
            job_id=job_id,
            task_id=task_id,
            row_id=row_id,
            column_key=column_key,
            result={
                'value': enriched_value,
                **({'sources': sources} if sources is not None else {}),
            }
        )

        await enqueue_next_task_for_job(
            job_id=job_id,
            task_manager=task_manager,
            api_key_service=api_key_service,
            sqs_client=sqs_client,
            request_id=request_id
        )
        
        logger.info(f"[{request_id}] Task {task_id} processing complete")

        return 'completed'
        
    except RateLimitError as e:
        provider = getattr(e, 'provider', None) or ai_config.get('provider') or 'unknown'
        use_byok = bool(ai_config.get('useBYOK'))

        system_rate_limited_providers = {'exa', 'tavily'}
        allow_delayed_retry = (provider == 'brave') or (use_byok and provider not in system_rate_limited_providers)

        if not allow_delayed_retry:
            if provider in system_rate_limited_providers:
                fail_message = f"Rate limited by {provider}."
            else:
                fail_message = f"Rate limited by {provider}."

            try:
                await postgres_service.write_enriched_result(
                    list_id=list_id,
                    row_id=row_id,
                    column_key=column_key,
                    enriched_value=fail_message,
                    sources=None
                )
                await notification_service.send_task_update(
                    job_id=job_id,
                    task_id=task_id,
                    row_id=row_id,
                    column_key=column_key,
                    status='failed',
                    result={'value': fail_message}
                )
            except Exception as write_err:
                logger.warning(f"[{request_id}] Failed to write/broadcast rate-limit placeholder for task {task_id}: {write_err}")

            await handle_task_failure(
                task_id, job_id,
                fail_message,
                'rate_limited',
                task_manager, notification_service, request_id
            )
            await enqueue_next_task_for_job(
                job_id=job_id,
                task_manager=task_manager,
                api_key_service=api_key_service,
                sqs_client=sqs_client,
                request_id=request_id
            )
            return 'rate_limited_failed'

        max_rate_limit_retries = _get_int_config('RATE_LIMIT_MAX_RETRIES_BYOK', 3)
        base_delay_seconds = _get_int_config('RATE_LIMIT_BASE_DELAY_SECONDS', 60)

        attempt_number = int(task_data.get('attemptNumber') or 1)
        if attempt_number >= max_rate_limit_retries:
            exhausted_message = f"Rate limited by {provider}. Exceeded retry limit ({max_rate_limit_retries})."
            try:
                await postgres_service.write_enriched_result(
                    list_id=list_id,
                    row_id=row_id,
                    column_key=column_key,
                    enriched_value=exhausted_message,
                    sources=None
                )
                await notification_service.send_task_update(
                    job_id=job_id,
                    task_id=task_id,
                    row_id=row_id,
                    column_key=column_key,
                    status='failed',
                    result={'value': exhausted_message}
                )
            except Exception as write_err:
                logger.warning(f"[{request_id}] Failed to write/broadcast retry-exhausted placeholder for task {task_id}: {write_err}")

            await handle_task_failure(
                task_id, job_id,
                exhausted_message,
                'rate_limit_exhausted',
                task_manager, notification_service, request_id
            )
            await enqueue_next_task_for_job(
                job_id=job_id,
                task_manager=task_manager,
                api_key_service=api_key_service,
                sqs_client=sqs_client,
                request_id=request_id
            )
            return 'rate_limited_failed'

        retry_after_seconds = getattr(e, 'retry_after_seconds', None)
        delay_seconds = retry_after_seconds if retry_after_seconds is not None else (base_delay_seconds * (2 ** (attempt_number - 1)))
        delay_seconds = int(min(max(delay_seconds, 0), 900))

        retry_message = f"Rate limited by {provider}. Retrying in {delay_seconds}s..."
        try:
            await postgres_service.write_enriched_result(
                list_id=list_id,
                row_id=row_id,
                column_key=column_key,
                enriched_value=retry_message,
                sources=None
            )
            await notification_service.send_task_update(
                job_id=job_id,
                task_id=task_id,
                row_id=row_id,
                column_key=column_key,
                status='queued',
                result={'value': retry_message}
            )
        except Exception as write_err:
            logger.warning(f"[{request_id}] Failed to write/broadcast retry placeholder for task {task_id}: {write_err}")

        await task_manager.update_task_status(
            task_id=task_id,
            job_id=job_id,
            status='queued',
            metadata={
                'rateLimitedAt': datetime.utcnow().isoformat(),
                'rateLimitProvider': provider,
                'rateLimitAttemptNumber': attempt_number,
                'rateLimitDelaySeconds': delay_seconds
            }
        )

        queue_url = get_config('SQS_QUEUE_URL')
        if queue_url:
            task_data['attemptNumber'] = attempt_number + 1
            sqs_client.send_message(
                QueueUrl=queue_url,
                MessageBody=json.dumps(task_data, default=_json_default),
                DelaySeconds=delay_seconds
            )

        await enqueue_next_task_for_job(
            job_id=job_id,
            task_manager=task_manager,
            api_key_service=api_key_service,
            sqs_client=sqs_client,
            request_id=request_id
        )
        return 'rate_limited_requeued'

    except EnrichmentError as e:
        logger.error(f"[{request_id}] Enrichment error for task {task_id}: {str(e)}")
        await handle_task_failure(
            task_id, job_id, str(e), 'enrichment_error',
            task_manager, notification_service, request_id
        )
        raise  # Re-raise for SQS retry
        
    except DatabaseError as e:
        logger.error(f"[{request_id}] Database error for task {task_id}: {str(e)}")
        await handle_task_failure(
            task_id, job_id, str(e), 'database_error',
            task_manager, notification_service, request_id
        )
        raise  # Re-raise for SQS retry
        
    except Exception as e:
        logger.error(f"[{request_id}] Unexpected error for task {task_id}: {str(e)}", exc_info=True)
        await handle_task_failure(
            task_id, job_id, str(e), 'unknown_error',
            task_manager, notification_service, request_id
        )
        raise  # Re-raise for SQS retry


async def enqueue_next_task_for_job(
    job_id: str,
    task_manager: TaskManager,
    api_key_service: ApiKeyService,
    sqs_client: Any,
    request_id: str
) -> None:
    queue_url = get_config('SQS_QUEUE_URL')
    if not queue_url:
        return

    task_item = await task_manager.claim_next_task_for_enqueue(job_id)
    if not task_item:
        return

    next_task_id = task_item.get('taskId')
    try:
        user_id = task_item.get('userId')
        task_type = task_item.get('taskType')
        payload = task_item.get('payload') or {}
        ai_cfg = task_item.get('aiConfig') or {}

        provider = ai_cfg.get('provider')
        use_byok = bool(ai_cfg.get('useBYOK'))

        user_api_key = None
        user_brave_api_key = None
        user_tavily_api_key = None

        if use_byok and provider and user_id:
            user_api_key = await api_key_service.get_user_api_key(user_id=user_id, service_name=provider)

        if task_type == 'eagle' and user_id:
            user_brave_api_key = await api_key_service.get_user_api_key(user_id=user_id, service_name='brave')

        if task_type == 'hawk' and user_id:
            user_tavily_api_key = await api_key_service.get_user_api_key(user_id=user_id, service_name='tavily')

        message_body = {
            'jobId': job_id,
            'taskId': next_task_id,
            'taskType': task_type,
            'rowId': task_item.get('rowId'),
            'rowIndex': task_item.get('rowIndex'),
            'userId': user_id,
            'listId': payload.get('listId'),
            'columnKey': task_item.get('columnKey'),
            'payload': {
                'originalPrompt': payload.get('originalPrompt'),
                'resolvedPrompt': payload.get('resolvedPrompt'),
                'templateVariables': payload.get('templateVariables') or {},
                'sourceColumns': payload.get('sourceColumns') or {},
                'rowData': payload.get('rowData') or {},
                'batchSize': payload.get('batchSize'),
                'priority': payload.get('priority'),
                'webhookUrl': payload.get('webhookUrl')
            },
            'aiConfig': {
                'provider': provider,
                'defaultModel': ai_cfg.get('defaultModel'),
                'fastModel': ai_cfg.get('fastModel'),
                'reasoningModel': ai_cfg.get('reasoningModel'),
                'useBYOK': use_byok,
                'userApiKey': user_api_key,
                'userBraveApiKey': user_brave_api_key,
                'userTavilyApiKey': user_tavily_api_key
            },
            'submittedAt': datetime.utcnow().isoformat(),
            'attemptNumber': 1,
            'metadata': {}
        }

        sqs_client.send_message(
            QueueUrl=queue_url,
            MessageBody=json.dumps(message_body, default=_json_default)
        )

        logger.info(f"[{request_id}] Enqueued next task {next_task_id} for job {job_id}")

    except Exception as e:
        logger.warning(f"[{request_id}] Failed to enqueue next task {next_task_id} for job {job_id}: {e}")
        if next_task_id:
            await task_manager.release_task_enqueue_claim(job_id=job_id, task_id=next_task_id)


async def handle_task_failure(
    task_id: str,
    job_id: str,
    error_message: str,
    error_type: str,
    task_manager: TaskManager,
    notification_service: NotificationService,
    request_id: str
) -> None:
    """
    Handle task failure by updating status and notifying clients
    """
    
    try:
        # Update task status to 'failed'
        await task_manager.update_task_status(
            task_id=task_id,
            job_id=job_id,
            status='failed',
            error_message=error_message,
            metadata={
                'failedAt': datetime.utcnow().isoformat(),
                'errorType': error_type
            }
        )
        
        # Increment job failed counter
        await task_manager.increment_job_failed(job_id)
        
        # Send WebSocket notification
        await notification_service.send_task_failed(
            job_id=job_id,
            task_id=task_id,
            error=error_message
        )
        
        logger.info(f"[{request_id}] Task {task_id} marked as failed")
        
    except Exception as e:
        logger.error(f"[{request_id}] Failed to handle task failure: {e}")


async def cleanup_services(
    postgres_service: PostgresService,
    notification_service: NotificationService
) -> None:
    """
    Cleanup service connections before Lambda exit
    """
    
    try:
        await postgres_service.close()
        # Notification service cleanup if needed
        logger.info("Services cleaned up successfully")
    except Exception as e:
        logger.error(f"Error during service cleanup: {e}")
