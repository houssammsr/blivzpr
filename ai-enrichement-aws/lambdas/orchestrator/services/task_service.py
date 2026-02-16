"""
Task service for creating and managing enrichment tasks in DynamoDB
Handles batch task creation and status tracking
"""

import logging
import uuid
from datetime import datetime, timedelta
from typing import List, Dict, Any, Tuple
from decimal import Decimal
import boto3
from botocore.exceptions import ClientError

from models.request_models import EnrichmentRequest, RowData
from models.user import AuthenticatedUser
from utils.constants import get_config, LIMITS
from utils.errors import DatabaseError
from utils.template import resolve_prompt_template, validate_template_variables

logger = logging.getLogger(__name__)


def _convert_floats_for_dynamo(value: Any):
    """Recursively convert float values to Decimal for DynamoDB compatibility."""
    if isinstance(value, float):
        # Use string round-trip to avoid binary float issues
        return Decimal(str(value))
    if isinstance(value, dict):
        return {k: _convert_floats_for_dynamo(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_convert_floats_for_dynamo(v) for v in value]
    return value


class TaskService:
    """
    Service for managing enrichment tasks in DynamoDB with batch operations
    """
    
    def __init__(self):
        self.dynamodb = boto3.resource(
            'dynamodb',
            region_name=get_config('AWS_REGION')
        )
        self.tasks_table = self.dynamodb.Table(get_config('DYNAMODB_TASKS_TABLE'))
    
    async def create_tasks_batch(
        self,
        job_id: str,
        user: AuthenticatedUser,
        request: EnrichmentRequest
    ) -> List[str]:
        """
        Create multiple tasks in batches for DynamoDB efficiency
        
        Args:
            job_id: Parent job identifier
            user: Authenticated user
            request: Enrichment request with rows
            
        Returns:
            List of created task IDs
            
        Raises:
            DatabaseError: If task creation fails
        """
        
        current_time = datetime.utcnow()
        ttl_expiration = current_time + timedelta(days=LIMITS['JOB_TTL_DAYS'])
        
        # Prepare all task items
        task_items = []
        task_ids = []
        skipped_rows = []
        
        for row in request.rows:
            # Resolve template variables if applicable (for raven/aitext tasks)
            resolved_prompt = request.prompt
            template_variables = {}
            
            if request.taskType in ['raven', 'falcon', 'falcon_v2', 'aitext', 'scrape_answer', 'http_api', 'integration'] and (
                (request.sourceColumns and len(request.sourceColumns) > 0) or (request.prompt and '{{' in request.prompt)
            ):
                # Validate template variables first
                if not validate_template_variables(request.prompt, request.sourceColumns, row.data):
                    logger.warning(f"Skipping row {row.rowId} - missing required template data")
                    skipped_rows.append(row.rowId)
                    continue
                
                # Resolve template variables
                resolved_prompt, template_variables = resolve_prompt_template(
                    template=request.prompt,
                    row_data=row.data,
                    source_columns=request.sourceColumns
                )
                
                # Skip if resolved prompt is empty or no valid data
                if not resolved_prompt.strip() or not any(template_variables.values()):
                    logger.warning(f"Skipping row {row.rowId} - resolved prompt is empty")
                    skipped_rows.append(row.rowId)
                    continue
            
            task_id = f"task_{uuid.uuid4().hex}"
            task_ids.append(task_id)
            
            task_item = {
                'taskId': task_id,
                'jobId': job_id,
                'userId': user.id,
                'status': 'queued',
                'sqsEnqueued': False,
                'taskType': request.taskType,
                'rowId': row.rowId,
                'rowIndex': row.rowIndex,  # Track row index for ordered results
                'columnKey': request.columnKey,
                'aiConfig': {
                    'provider': request.aiProvider,
                    'defaultModel': request.defaultModel,
                    'fastModel': request.fastModel,
                    'reasoningModel': request.reasoningModel,
                    'useBYOK': request.useBYOK
                },
                'httpApiConfig': request.httpApiConfig if request.taskType == 'http_api' else None,
                'connectionId': request.connectionId if request.taskType == 'http_api' else None,
                'integrationConfig': request.integrationConfig if request.taskType == 'integration' else None,
                'payload': {
                    'originalPrompt': request.prompt,  # Keep original template
                    'resolvedPrompt': resolved_prompt,  # Resolved prompt for processing
                    'templateVariables': template_variables,  # Template variable values
                    'sourceColumns': request.sourceColumns or {},  # Template mapping
                    'rowData': row.data,
                    'listId': request.listId,
                    'batchSize': request.batchSize or LIMITS['DEFAULT_BATCH_SIZE'],
                    'priority': request.priority or 'medium',
                    'webhookUrl': request.webhookUrl
                },
                'retryCount': 0,
                'createdAt': current_time.isoformat(),
                'updatedAt': current_time.isoformat(),
                'ttlExpiration': int(ttl_expiration.timestamp())
            }

            # DynamoDB does not accept native Python float values
            task_item = _convert_floats_for_dynamo(task_item)
            
            task_items.append(task_item)
        
        if skipped_rows:
            logger.info(f"Skipped {len(skipped_rows)} rows due to missing/empty template data: {skipped_rows[:5]}...")
        
        logger.info(f"Creating {len(task_items)} tasks for job {job_id}")
        
        # Batch write tasks to DynamoDB
        try:
            await self._batch_write_tasks(task_items)
            logger.info(f"Successfully created {len(task_ids)} tasks for job {job_id}")
            return task_ids
            
        except Exception as e:
            logger.error(f"Failed to create tasks for job {job_id}: {e}")
            raise DatabaseError(f"Task creation failed: {str(e)}")
    
    async def _batch_write_tasks(self, task_items: List[Dict[str, Any]]) -> None:
        """
        Write tasks to DynamoDB in batches of 25 (DynamoDB limit)
        
        Args:
            task_items: List of task items to write
            
        Raises:
            DatabaseError: If batch write fails
        """
        
        batch_size = LIMITS['DYNAMODB_BATCH_SIZE']  # 25
        
        for i in range(0, len(task_items), batch_size):
            batch = task_items[i:i + batch_size]
            
            # Prepare batch write request
            with self.tasks_table.batch_writer() as batch_writer:
                for task_item in batch:
                    batch_writer.put_item(Item=task_item)
            
            logger.info(f"Wrote batch of {len(batch)} tasks (items {i+1}-{i+len(batch)})")
    
    async def get_task(self, task_id: str, job_id: str = None) -> Dict[str, Any]:
        """
        Retrieve task details from DynamoDB
        
        Args:
            task_id: Task identifier
            job_id: Optional job ID for validation (not used in key)
            
        Returns:
            Task data or None if not found
        """
        
        try:
            # Primary key is taskId only (HASH key)
            response = self.tasks_table.get_item(Key={'taskId': task_id})
            
            task_item = response.get('Item')
            
            # Validate jobId if provided
            if task_item and job_id and task_item.get('jobId') != job_id:
                logger.warning(f"Task {task_id} does not belong to job {job_id}")
                return None
            
            return task_item
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error retrieving task {task_id}: {error_code}")
            raise DatabaseError(f"Failed to retrieve task: {error_code}")
    
    async def update_task_status(
        self,
        task_id: str,
        status: str,
        result: Dict[str, Any] = None,
        error_message: str = None
    ) -> bool:
        """
        Update task status and results
        
        Args:
            task_id: Task identifier
            status: New status (processing, completed, failed)
            result: Task execution results
            error_message: Error message if failed
            
        Returns:
            True if update successful
        """
        
        try:
            update_expression = "SET #status = :status, updatedAt = :updated_at"
            expression_attribute_names = {'#status': 'status'}
            expression_attribute_values = {
                ':status': status,
                ':updated_at': datetime.utcnow().isoformat()
            }
            
            # Add result data
            if result:
                update_expression += ", #result = :result"
                expression_attribute_names['#result'] = 'result'
                expression_attribute_values[':result'] = result
            
            # Add error information
            if error_message:
                update_expression += ", errorMessage = :error"
                expression_attribute_values[':error'] = error_message
            
            # Set completion time for completed/failed tasks
            if status in ['completed', 'failed']:
                update_expression += ", completedAt = :completed_at"
                expression_attribute_values[':completed_at'] = datetime.utcnow().isoformat()
            
            self.tasks_table.update_item(
                Key={'taskId': task_id},
                UpdateExpression=update_expression,
                ExpressionAttributeNames=expression_attribute_names,
                ExpressionAttributeValues=expression_attribute_values
            )
            
            logger.info(f"Updated task {task_id} status to {status}")
            return True
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error updating task {task_id}: {error_code}")
            return False

    async def mark_tasks_enqueued(self, job_id: str, task_ids: List[str]) -> int:
        """Mark tasks as enqueued in SQS for progressive dispatch."""

        if not task_ids:
            return 0

        updated = 0
        now_iso = datetime.utcnow().isoformat()

        for task_id in task_ids:
            try:
                self.tasks_table.update_item(
                    Key={
                        'taskId': task_id,
                        'jobId': job_id
                    },
                    UpdateExpression="SET sqsEnqueued = :true, sqsEnqueuedAt = :ts, updatedAt = :updated_at",
                    ExpressionAttributeValues={
                        ':true': True,
                        ':ts': now_iso,
                        ':updated_at': now_iso
                    }
                )
                updated += 1
            except Exception as e:
                logger.warning(f"Failed to mark task {task_id} as enqueued: {e}")

        return updated
    
    async def get_job_tasks(
        self, 
        job_id: str, 
        status: str = None,
        limit: int = None
    ) -> List[Dict[str, Any]]:
        """
        Get all tasks for a job, optionally filtered by status
        
        Args:
            job_id: Job identifier
            status: Optional status filter
            limit: Optional limit on results
            
        Returns:
            List of task records
        """
        
        try:
            # Use GSI to query by jobId
            if status:
                # Query jobId-status-index GSI
                response = self.tasks_table.query(
                    IndexName='jobId-status-index',
                    KeyConditionExpression='jobId = :job_id AND #status = :status',
                    ExpressionAttributeNames={'#status': 'status'},
                    ExpressionAttributeValues={
                        ':job_id': job_id,
                        ':status': status
                    },
                    Limit=limit if limit else 1000
                )
            else:
                # Query jobId-createdAt-index GSI  
                response = self.tasks_table.query(
                    IndexName='jobId-createdAt-index',
                    KeyConditionExpression='jobId = :job_id',
                    ExpressionAttributeValues={':job_id': job_id},
                    Limit=limit if limit else 1000
                )
            
            return response.get('Items', [])
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error querying tasks for job {job_id}: {error_code}")
            raise DatabaseError(f"Failed to query job tasks: {error_code}")
    
    async def get_task_statistics(self, job_id: str) -> Dict[str, int]:
        """
        Get task statistics for a job
        
        Args:
            job_id: Job identifier
            
        Returns:
            Dictionary with task counts by status
        """
        
        try:
            stats = {
                'total': 0,
                'queued': 0,
                'processing': 0,
                'completed': 0,
                'failed': 0
            }
            
            # Query all tasks for the job
            tasks = await self.get_job_tasks(job_id)
            
            for task in tasks:
                status = task.get('status', 'unknown')
                stats['total'] += 1
                if status in stats:
                    stats[status] += 1
            
            logger.info(f"Task statistics for job {job_id}: {stats}")
            return stats
            
        except Exception as e:
            logger.error(f"Error getting task statistics for job {job_id}: {e}")
            return {'total': 0, 'queued': 0, 'processing': 0, 'completed': 0, 'failed': 0}
    
    async def increment_retry_count(self, task_id: str) -> int:
        """
        Increment retry count for a failed task
        
        Args:
            task_id: Task identifier
            
        Returns:
            New retry count
        """
        
        try:
            response = self.tasks_table.update_item(
                Key={'taskId': task_id},
                UpdateExpression="ADD retryCount :increment SET updatedAt = :updated_at",
                ExpressionAttributeValues={
                    ':increment': 1,
                    ':updated_at': datetime.utcnow().isoformat()
                },
                ReturnValues="UPDATED_NEW"
            )
            
            new_retry_count = response['Attributes']['retryCount']
            logger.info(f"Task {task_id} retry count incremented to {new_retry_count}")
            
            return new_retry_count
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error incrementing retry count for task {task_id}: {error_code}")
            return 0
