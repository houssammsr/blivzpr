"""
HTTP API Worker Lambda Function

Processes HTTP API enrichment tasks from SQS queue:
1. Parse SQS message with task details
2. Execute HTTP request with template variable substitution
3. Extract response data based on field path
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

from services.http_api_service import HttpApiService
from services.database_service import PostgresService
from services.notification_service import NotificationService
from services.task_manager import TaskManager
from services.connection_service import ConnectionService
from utils.errors import HttpApiError, DatabaseError, QueueError, RateLimitError, SSRFError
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
    SQS batch handler for HTTP API enrichment tasks
    
    Args:
        event: SQS event with Records array
        context: Lambda context
        
    Returns:
        Batch item failures for partial batch handling
    """
    
    request_id = context.aws_request_id
    record_count = len(event.get('Records', []))
    
    logger.info(f"[{request_id}] HTTP API Worker Lambda started - Processing {record_count} SQS messages")
    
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
    http_api_service = HttpApiService()
    postgres_service = PostgresService()
    notification_service = NotificationService()
    task_manager = TaskManager()
    connection_service = ConnectionService()
    sqs_client = boto3.client('sqs')
    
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
                job_id = task_data['jobId']
                task_id = task_data['taskId']
                
                logger.info(f"[{request_id}] Processing HTTP API task {task_id} for job {job_id}")
                
                # Process the task
                outcome = await process_task(
                    task_data=task_data,
                    http_api_service=http_api_service,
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
    http_api_service: HttpApiService,
    postgres_service: PostgresService,
    notification_service: NotificationService,
    task_manager: TaskManager,
    connection_service: ConnectionService,
    sqs_client: Any,
    request_id: str
) -> str:
    """
    Process a single HTTP API enrichment task
    """
    
    job_id = task_data['jobId']
    task_id = task_data['taskId']
    row_id = task_data['rowId']
    list_id = task_data['listId']
    column_key = task_data['columnKey']
    payload = task_data['payload']
    http_config = task_data.get('httpApiConfig', {})
    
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
        
        logger.info(f"[{request_id}] Executing HTTP API request for task {task_id}")
        
        # 2. Fetch connection secret if connectionId is present
        connection_id = task_data.get('connectionId') or http_config.get('connectionId')
        decrypted_secret = None
        connection_data = None
        
        if connection_id:
            logger.info(f"Connection ID: {connection_id}")
            user_id = task_data.get('userId')
            logger.info(f"User ID: {user_id}")
            connection_data = await connection_service.get_connection(connection_id, user_id)
            if connection_data:
                logger.info(f"Connection data loaded: name={connection_data.get('name')}, allowedHosts={connection_data.get('allowedHosts')}, authType={connection_data.get('authType')}")
                if connection_data.get('encryptedSecret'):
                    decrypted_secret = await connection_service.decrypt_secret(connection_data)
                    logger.info(f"Decrypted secret: {'[present]' if decrypted_secret else '[failed]'}")
            else:
                logger.warning(f"Connection {connection_id} not found for user {user_id}")
        
        # 3. Execute HTTP API request
        result = await http_api_service.execute_request(
            http_config=http_config,
            row_data=payload.get('rowData', {}),
            template_variables=payload.get('templateVariables', {}),
            connection_data=connection_data,
            decrypted_secret=decrypted_secret
        )
        
        # Result is stored as full JSON response (jsonb column type)
        enriched_value = result
        
        execution_time = (datetime.utcnow() - start_time).total_seconds()
        execution_time_decimal = Decimal(str(execution_time))
        logger.info(f"[{request_id}] HTTP request completed in {execution_time:.2f}s")
        
        # 4. Write enriched result to PostgreSQL (list_rows.data JSONB)
        # Store full response as jsonb (no sources for HTTP API)
        write_success = await postgres_service.write_enriched_result(
            list_id=list_id,
            row_id=row_id,
            column_key=column_key,
            enriched_value=enriched_value,
            sources=None
        )
        
        if not write_success:
            raise DatabaseError("Failed to write enriched result to PostgreSQL")
        
        logger.info(f"[{request_id}] Result written to PostgreSQL for row {row_id}")
        
        # 5. Update task status to 'completed' in DynamoDB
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
        await enqueue_next_task_for_job(
            job_id=job_id,
            task_manager=task_manager,
            connection_service=connection_service,
            sqs_client=sqs_client,
            request_id=request_id
        )
        
        logger.info(f"[{request_id}] Task {task_id} processing complete")

        return 'completed'
        
    except SSRFError as e:
        logger.error(f"[{request_id}] SSRF protection blocked request for task {task_id}: {str(e)}")
        await handle_task_failure(
            task_id, job_id, f"Request blocked: {str(e)}", 'ssrf_blocked',
            task_manager, notification_service, request_id
        )
        # Do not retry SSRF violations
        await enqueue_next_task_for_job(
            job_id=job_id,
            task_manager=task_manager,
            connection_service=connection_service,
            sqs_client=sqs_client,
            request_id=request_id
        )
        return 'ssrf_blocked'

    except RateLimitError as e:
        # Handle rate limiting with retry logic
        max_rate_limit_retries = _get_int_config('RATE_LIMIT_MAX_RETRIES', 3)
        base_delay_seconds = _get_int_config('RATE_LIMIT_BASE_DELAY_SECONDS', 60)

        attempt_number = int(task_data.get('attemptNumber') or 1)
        if attempt_number >= max_rate_limit_retries:
            exhausted_message = f"Rate limited. Exceeded retry limit ({max_rate_limit_retries})."
            await handle_task_failure(
                task_id, job_id,
                exhausted_message,
                'rate_limit_exhausted',
                task_manager, notification_service, request_id
            )
            await enqueue_next_task_for_job(
                job_id=job_id,
                task_manager=task_manager,
                connection_service=connection_service,
                sqs_client=sqs_client,
                request_id=request_id
            )
            return 'rate_limited_failed'

        retry_after_seconds = getattr(e, 'retry_after_seconds', None)
        delay_seconds = retry_after_seconds if retry_after_seconds is not None else (base_delay_seconds * (2 ** (attempt_number - 1)))
        delay_seconds = int(min(max(delay_seconds, 0), 900))

        await task_manager.update_task_status(
            task_id=task_id,
            job_id=job_id,
            status='queued',
            metadata={
                'rateLimitedAt': datetime.utcnow().isoformat(),
                'rateLimitAttemptNumber': attempt_number,
                'rateLimitDelaySeconds': delay_seconds
            }
        )

        queue_url = get_config('HTTP_API_SQS_QUEUE_URL')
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
            connection_service=connection_service,
            sqs_client=sqs_client,
            request_id=request_id
        )
        return 'rate_limited_requeued'

    except HttpApiError as e:
        logger.error(f"[{request_id}] HTTP API error for task {task_id}: {str(e)}")
        await handle_task_failure(
            task_id, job_id, str(e), 'http_api_error',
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
    connection_service: ConnectionService,
    sqs_client: Any,
    request_id: str
) -> None:
    """Progressive refill: claim and enqueue the next waiting task for this job"""
    queue_url = get_config('HTTP_API_SQS_QUEUE_URL')
    if not queue_url:
        return

    task_item = await task_manager.claim_next_task_for_enqueue(job_id)
    if not task_item:
        return

    next_task_id = task_item.get('taskId')
    try:
        user_id = task_item.get('userId')
        payload = task_item.get('payload') or {}
        http_config = task_item.get('httpApiConfig') or {}

        message_body = {
            'jobId': job_id,
            'taskId': next_task_id,
            'taskType': 'http_api',
            'rowId': task_item.get('rowId'),
            'rowIndex': task_item.get('rowIndex'),
            'userId': user_id,
            'listId': payload.get('listId'),
            'columnKey': task_item.get('columnKey'),
            'payload': {
                'rowData': payload.get('rowData') or {},
                'templateVariables': payload.get('templateVariables') or {},
            },
            'httpApiConfig': http_config,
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
        logger.info("Services cleaned up successfully")
    except Exception as e:
        logger.error(f"Error during service cleanup: {e}")
