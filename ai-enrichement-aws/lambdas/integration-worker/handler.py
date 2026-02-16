"""
Integration Worker Lambda Function

Processes integration enrichment tasks from SQS queue:
1. Parse SQS message with task details and integration config
2. Resolve input mappings from row data
3. Execute integration API request (Prospeo, etc.)
4. Update task status in DynamoDB
5. Write enriched results to Neon PostgreSQL (list_rows.data JSONB)
6. Send WebSocket notifications to connected clients
7. Handle errors and retries with progressive refill
"""

import json
import logging
import asyncio
from typing import Dict, Any, List
from datetime import datetime
from decimal import Decimal

import boto3

from services.integration_service import IntegrationService
from services.database_service import PostgresService
from services.notification_service import NotificationService
from services.task_manager import TaskManager
from services.connection_service import IntegrationConnectionService
from utils.errors import IntegrationError, DatabaseError, QueueError, RateLimitError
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
    SQS batch handler for integration enrichment tasks
    
    Args:
        event: SQS event with Records array
        context: Lambda context
        
    Returns:
        Batch item failures for partial batch handling
    """
    
    request_id = context.aws_request_id
    record_count = len(event.get('Records', []))
    
    logger.info(f"[{request_id}] Integration Worker Lambda started - Processing {record_count} SQS messages")
    
    # Run async handler
    return asyncio.run(process_batch(event, request_id))


async def process_batch(event: Dict[str, Any], request_id: str) -> Dict[str, Any]:
    """
    Process batch of SQS messages asynchronously with controlled parallelism
    
    Returns:
        batchItemFailures for SQS partial batch handling
    """
    
    records = event.get('Records', [])
    batch_item_failures = []
    
    # Initialize services (shared across batch for connection reuse)
    try:
        logger.info(f"[{request_id}] Initializing services...")
        integration_service = IntegrationService()
        postgres_service = PostgresService()
        notification_service = NotificationService()
        task_manager = TaskManager()
        connection_service = IntegrationConnectionService()
        sqs_client = boto3.client('sqs')
        logger.info(f"[{request_id}] Services initialized successfully")
    except Exception as e:
        logger.error(f"[{request_id}] Failed to initialize services: {type(e).__name__}: {str(e)}", exc_info=True)
        # Return all records as failures so SQS will retry
        return {
            'batchItemFailures': [{'itemIdentifier': r['messageId']} for r in records]
        }
    
    # Semaphore to limit concurrent task processing
    max_concurrent_tasks = _get_int_config('MAX_CONCURRENT_TASKS', 5)
    semaphore = asyncio.Semaphore(max_concurrent_tasks)
    
    logger.info(f"[{request_id}] Processing {len(records)} tasks with max {max_concurrent_tasks} concurrent executions")
    
    # Create tasks for parallel processing
    async def process_with_semaphore(record):
        """Process single record with semaphore control"""
        async with semaphore:
            message_id = record['messageId']
            
            try:
                # Parse SQS message
                task_data = json.loads(record['body'])
                job_id = task_data.get('jobId', 'MISSING')
                task_id = task_data.get('taskId', 'MISSING')
                
                # Log critical task data fields
                logger.info(f"[{request_id}] Processing task {task_id}: jobId={job_id}, has_payload={task_data.get('payload') is not None}, has_integrationConfig={task_data.get('integrationConfig') is not None}")
                
                # Process the task
                outcome = await process_task(
                    task_data=task_data,
                    integration_service=integration_service,
                    postgres_service=postgres_service,
                    notification_service=notification_service,
                    task_manager=task_manager,
                    connection_service=connection_service,
                    sqs_client=sqs_client,
                    request_id=request_id
                )

                if outcome == 'completed':
                    logger.info(f"[{request_id}] Task {task_id} completed successfully")
                elif outcome == 'rate_limited_requeued':
                    logger.info(f"[{request_id}] Task {task_id} rate-limited and requeued")
                elif outcome == 'rate_limited_failed':
                    logger.info(f"[{request_id}] Task {task_id} rate-limited and failed")
                else:
                    logger.info(f"[{request_id}] Task {task_id} finished with outcome={outcome}")
                
                return None  # Success
                
            except Exception as e:
                logger.error(f"[{request_id}] Task processing failed for message {message_id}: {str(e)}", exc_info=True)
                return message_id  # Return message_id for failure tracking
    
    # Process all tasks in parallel (limited by semaphore)
    results = await asyncio.gather(
        *[process_with_semaphore(record) for record in records],
        return_exceptions=False
    )
    
    # Collect failures
    for result in results:
        if result is not None:  # result is message_id if failed
            batch_item_failures.append({
                'itemIdentifier': result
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
    integration_service: IntegrationService,
    postgres_service: PostgresService,
    notification_service: NotificationService,
    task_manager: TaskManager,
    connection_service: IntegrationConnectionService,
    sqs_client: Any,
    request_id: str
) -> str:
    """
    Process a single integration enrichment task
    """
    
    job_id = task_data['jobId']
    task_id = task_data['taskId']
    row_id = task_data['rowId']
    list_id = task_data['listId']
    column_key = task_data['columnKey']
    
    # Robust extraction with type checking
    payload = task_data.get('payload')
    if payload is None or not isinstance(payload, dict):
        payload = {}
    
    integration_config = task_data.get('integrationConfig')
    if integration_config is None or not isinstance(integration_config, dict):
        integration_config = {}
    
    # Log task data structure for debugging
    logger.info(f"[{request_id}] Task {task_id} data: payload_type={type(payload).__name__}, integration_config_type={type(integration_config).__name__}, has_rowData={payload.get('rowData') is not None}, has_inputMappings={integration_config.get('inputMappings') is not None}")
    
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
        
        integration_key = integration_config.get('integrationKey', '')
        logger.info(f"[{request_id}] Executing integration {integration_key} for task {task_id}")
        
        # 2. Fetch connection secret
        connection_id = integration_config.get('connectionId')
        decrypted_secret = None
        
        if connection_id:
            user_id = task_data.get('userId')
            logger.info(f"[{request_id}] Fetching connection {connection_id} for user {user_id}")
            connection_data = await connection_service.get_connection(connection_id, user_id)
            if connection_data:
                logger.info(f"[{request_id}] Connection loaded: name={connection_data.get('name')}")
                if connection_data.get('encryptedSecret'):
                    decrypted_secret = await connection_service.decrypt_secret(connection_data)
                    logger.info(f"[{request_id}] Decrypted secret: {'[present]' if decrypted_secret else '[failed]'}")
            else:
                raise IntegrationError(f"Connection {connection_id} not found")
        else:
            raise IntegrationError("No connection ID provided for integration task")
        
        # 3. Execute integration request
        input_mappings = integration_config.get('inputMappings') or {}
        row_data = payload.get('rowData') or {}
        
        # For OAuth integrations (like Google Slides), pass connection and user metadata
        if integration_key.startswith('google_'):
            user_id = task_data.get('userId')
            input_mappings['__connection_id__'] = connection_id
            input_mappings['__user_id__'] = user_id
            logger.info(f"[{request_id}] OAuth integration detected, passing connection metadata")
        
        logger.info(f"[{request_id}] Calling integration with: integration_key={integration_key}, input_mappings_keys={list(input_mappings.keys())}, row_data_keys={list(row_data.keys())}")
        
        result = await integration_service.execute_integration(
            integration_key=integration_key,
            input_mappings=input_mappings,
            row_data=row_data,
            api_key=decrypted_secret
        )
        
        logger.info(f"[{request_id}] Integration returned result with keys: {list(result.keys()) if isinstance(result, dict) else type(result).__name__}")
        
        # Result is stored as full JSON response (jsonb column type)
        enriched_value = result
        
        execution_time = (datetime.utcnow() - start_time).total_seconds()
        execution_time_decimal = Decimal(str(execution_time))
        logger.info(f"[{request_id}] Integration request completed in {execution_time:.2f}s")
        
        # 4. Write enriched result to PostgreSQL (list_rows.data JSONB)
        write_success = await postgres_service.write_enriched_result(
            list_id=list_id,
            row_id=row_id,
            column_key=column_key,
            enriched_value=enriched_value,
            sources=None
        )
        
        if not write_success:
            raise DatabaseError("Failed to write enriched result to PostgreSQL")
        
        logger.info(f"[{request_id}] ✅ Postgres write SUCCESS for row {row_id}")
        
        # 5. Update task status to 'completed' in DynamoDB
        logger.info(f"[{request_id}] Updating DynamoDB status to completed...")
        await task_manager.update_task_status(
            task_id=task_id,
            job_id=job_id,
            status='completed',
            result={
                'value': enriched_value,
                'executionTimeSeconds': execution_time_decimal
            },
            metadata={
                'executionTimeSeconds': execution_time_decimal
            }
        )
        
        # 6. Increment job counters
        await task_manager.increment_job_completed(job_id)
        
        # 7. Send WebSocket notification
        logger.info(f"[{request_id}] Sending WebSocket task_completed notification...")
        await notification_service.send_task_completed(
            job_id=job_id,
            task_id=task_id,
            row_id=row_id,
            column_key=column_key,
            result={
                'value': enriched_value,
            }
        )

        # 8. Progressive refill: enqueue next waiting task for this job
        logger.info(f"[{request_id}] Attempting progressive refill for job {job_id}...")
        await enqueue_next_task_for_job(
            job_id=job_id,
            task_manager=task_manager,
            connection_service=connection_service,
            sqs_client=sqs_client,
            request_id=request_id
        )
        
        logger.info(f"[{request_id}] Task {task_id} processing complete")

        return 'completed'
        
    except RateLimitError as e:
        # Handle rate limiting with retry logic
        max_rate_limit_retries = _get_int_config('RATE_LIMIT_MAX_RETRIES', 3)
        base_delay_seconds = _get_int_config('RATE_LIMIT_BASE_DELAY_SECONDS', 60)

        current_attempt = task_data.get('attemptNumber', 1)

        if current_attempt < max_rate_limit_retries:
            delay = base_delay_seconds * (2 ** (current_attempt - 1))
            logger.warning(f"[{request_id}] Rate limited for task {task_id}, retry {current_attempt}/{max_rate_limit_retries} in {delay}s")

            await task_manager.update_task_status(
                task_id=task_id,
                job_id=job_id,
                status='rate_limited',
                metadata={
                    'rateLimitedAt': datetime.utcnow().isoformat(),
                    'retryAttempt': current_attempt,
                    'nextRetryDelaySeconds': delay
                }
            )

            # Requeue with delay
            try:
                requeue_body = dict(task_data)
                requeue_body['attemptNumber'] = current_attempt + 1
                queue_url = get_config('INTEGRATION_SQS_QUEUE_URL')
                if not queue_url:
                    raise ValueError('INTEGRATION_SQS_QUEUE_URL not configured')
                sqs_client.send_message(
                    QueueUrl=queue_url,
                    MessageBody=json.dumps(requeue_body, default=_json_default),
                    DelaySeconds=min(delay, 900)
                )
                return 'rate_limited_requeued'
            except Exception as eq:
                logger.error(f"[{request_id}] Failed to requeue rate-limited task {task_id}: {eq}")
                await handle_task_failure(
                    task_id, job_id, f"Rate limit exceeded and requeue failed: {str(e)}", 'rate_limit_failed',
                    task_manager, notification_service, request_id
                )
                await enqueue_next_task_for_job(job_id, task_manager, connection_service, sqs_client, request_id)
                return 'rate_limited_failed'
        else:
            logger.error(f"[{request_id}] Rate limit retries exhausted for task {task_id}")
            await handle_task_failure(
                task_id, job_id, f"Rate limit exceeded after {max_rate_limit_retries} retries", 'rate_limit_exhausted',
                task_manager, notification_service, request_id
            )
            await enqueue_next_task_for_job(job_id, task_manager, connection_service, sqs_client, request_id)
            return 'rate_limited_failed'

    except IntegrationError as e:
        logger.error(f"[{request_id}] Integration error for task {task_id}: {str(e)}")
        await handle_task_failure(
            task_id, job_id, str(e), 'integration_error',
            task_manager, notification_service, request_id
        )
        await enqueue_next_task_for_job(job_id, task_manager, connection_service, sqs_client, request_id)
        return 'integration_error'
        
    except DatabaseError as e:
        logger.error(f"[{request_id}] Database error for task {task_id}: {str(e)}")
        await handle_task_failure(
            task_id, job_id, str(e), 'database_error',
            task_manager, notification_service, request_id
        )
        await enqueue_next_task_for_job(job_id, task_manager, connection_service, sqs_client, request_id)
        return 'database_error'
        
    except Exception as e:
        error_type = type(e).__name__
        logger.error(f"[{request_id}] ❌ Unexpected {error_type} for task {task_id}: {str(e)}", exc_info=True)
        await handle_task_failure(
            task_id, job_id, f"Unexpected error: {str(e)}", 'unexpected_error',
            task_manager, notification_service, request_id
        )
        await enqueue_next_task_for_job(job_id, task_manager, connection_service, sqs_client, request_id)
        raise  # Re-raise for SQS retry


async def handle_task_failure(
    task_id: str,
    job_id: str,
    error_message: str,
    error_type: str,
    task_manager: TaskManager,
    notification_service: NotificationService,
    request_id: str
):
    """Handle task failure - update status and notify"""
    
    logger.error(f"[{request_id}] Task {task_id} failed: {error_type} - {error_message}")
    
    # Update task status to failed
    await task_manager.update_task_status(
        task_id=task_id,
        job_id=job_id,
        status='failed',
        result={
            'error': error_message,
            'errorType': error_type
        },
        metadata={
            'failedAt': datetime.utcnow().isoformat(),
            'errorType': error_type
        }
    )
    
    # Increment failed counter
    await task_manager.increment_job_failed(job_id)
    
    # Send failure notification
    await notification_service.send_task_failed(
        job_id=job_id,
        task_id=task_id,
        error=error_message
    )


async def enqueue_next_task_for_job(
    job_id: str,
    task_manager: TaskManager,
    connection_service: IntegrationConnectionService,
    sqs_client: Any,
    request_id: str
):
    """Progressive refill: claim and enqueue the next waiting task for this job"""
    queue_url = get_config('INTEGRATION_SQS_QUEUE_URL')
    if not queue_url:
        return
    
    task_item = await task_manager.claim_next_task_for_enqueue(job_id)
    if not task_item:
        return
    
    next_task_id = task_item.get('taskId')
    try:
        user_id = task_item.get('userId')
        payload = task_item.get('payload') or {}
        integration_config = task_item.get('integrationConfig') or {}
        
        message_body = {
            'jobId': job_id,
            'taskId': next_task_id,
            'taskType': 'integration',
            'rowId': task_item.get('rowId'),
            'rowIndex': task_item.get('rowIndex'),
            'userId': user_id,
            'listId': payload.get('listId'),
            'columnKey': task_item.get('columnKey'),
            'payload': {
                'rowData': payload.get('rowData') or {},
                'templateVariables': payload.get('templateVariables') or {},
            },
            'integrationConfig': integration_config,
            'connectionId': task_item.get('connectionId'),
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
        await task_manager.release_task_enqueue_claim(next_task_id, job_id)


async def cleanup_services(
    postgres_service: PostgresService,
    notification_service: NotificationService
):
    """Cleanup service connections"""
    try:
        await postgres_service.close()
    except Exception as e:
        logger.warning(f"Error closing PostgresService: {e}")
    
    try:
        await notification_service.close()
    except Exception as e:
        logger.warning(f"Error closing NotificationService: {e}")
