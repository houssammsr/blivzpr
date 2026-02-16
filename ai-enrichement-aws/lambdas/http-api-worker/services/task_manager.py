"""
Task manager service for updating task and job status in DynamoDB
Handles atomic operations and counter increments
"""

import logging
import boto3
from typing import Dict, Any, Optional, List
from datetime import datetime
from botocore.exceptions import ClientError
from boto3.dynamodb.conditions import Key, Attr

from utils.constants import get_config
from utils.errors import DatabaseError

logger = logging.getLogger(__name__)


class TaskManager:
    """
    Service for managing task and job status in DynamoDB
    """
    
    def __init__(self):
        self.dynamodb = boto3.resource('dynamodb')
        self.tasks_table = self.dynamodb.Table(get_config('DYNAMODB_TASKS_TABLE'))
        self.jobs_table = self.dynamodb.Table(get_config('DYNAMODB_JOBS_TABLE'))

    async def claim_next_task_for_enqueue(self, job_id: str, scan_limit: int = 25) -> Optional[Dict[str, Any]]:
        """
        Claim and return the next waiting task for progressive refill
        """
        try:
            exclusive_start_key: Optional[Dict[str, Any]] = None
            pages_scanned = 0
            max_pages = 40

            while pages_scanned < max_pages:
                query_kwargs: Dict[str, Any] = {
                    'IndexName': 'jobId-createdAt-index',
                    'KeyConditionExpression': Key('jobId').eq(job_id),
                    'FilterExpression': (
                        Attr('status').eq('queued') &
                        (Attr('sqsEnqueued').eq(False) | Attr('sqsEnqueued').not_exists())
                    ),
                    'Limit': scan_limit,
                    'ScanIndexForward': True
                }

                if exclusive_start_key:
                    query_kwargs['ExclusiveStartKey'] = exclusive_start_key

                response = self.tasks_table.query(**query_kwargs)

                items: List[Dict[str, Any]] = response.get('Items', [])
                for item in items:
                    task_id = item.get('taskId')
                    if not task_id:
                        continue

                    try:
                        now_iso = datetime.utcnow().isoformat()
                        self.tasks_table.update_item(
                            Key={
                                'taskId': task_id,
                                'jobId': job_id
                            },
                            UpdateExpression="SET sqsEnqueued = :true, sqsEnqueuedAt = :ts, updatedAt = :updated_at",
                            ConditionExpression="#status = :queued AND (attribute_not_exists(sqsEnqueued) OR sqsEnqueued = :false)",
                            ExpressionAttributeNames={
                                '#status': 'status'
                            },
                            ExpressionAttributeValues={
                                ':true': True,
                                ':false': False,
                                ':queued': 'queued',
                                ':ts': now_iso,
                                ':updated_at': now_iso
                            }
                        )

                        item['sqsEnqueued'] = True
                        item['sqsEnqueuedAt'] = now_iso
                        item['updatedAt'] = now_iso
                        return item
                    except ClientError as e:
                        if e.response['Error']['Code'] == 'ConditionalCheckFailedException':
                            continue
                        raise

                exclusive_start_key = response.get('LastEvaluatedKey')
                if not exclusive_start_key:
                    return None

                pages_scanned += 1

            logger.warning(f"claim_next_task_for_enqueue exhausted pagination for job {job_id} without finding a task")
            return None
        except Exception as e:
            logger.error(f"Error claiming next task for job {job_id}: {e}")
            return None

    async def release_task_enqueue_claim(self, job_id: str, task_id: str) -> bool:
        """
        Release a task enqueue claim if enqueue failed
        """
        try:
            now_iso = datetime.utcnow().isoformat()
            self.tasks_table.update_item(
                Key={
                    'taskId': task_id,
                    'jobId': job_id
                },
                UpdateExpression="SET sqsEnqueued = :false, updatedAt = :updated_at",
                ExpressionAttributeValues={
                    ':false': False,
                    ':updated_at': now_iso
                }
            )
            return True
        except Exception as e:
            logger.error(f"Failed to release enqueue claim for task {task_id}: {e}")
            return False
    
    async def update_task_status(
        self,
        task_id: str,
        job_id: str,
        status: str,
        result: Dict[str, Any] = None,
        error_message: str = None,
        metadata: Dict[str, Any] = None
    ) -> bool:
        """
        Update task status and optionally add result or error
        """
        
        try:
            update_expression = "SET #status = :status, updatedAt = :updated_at"
            expression_attribute_names = {'#status': 'status'}
            expression_attribute_values = {
                ':status': status,
                ':updated_at': datetime.utcnow().isoformat()
            }
            
            if result:
                update_expression += ", #result = :result"
                expression_attribute_names['#result'] = 'result'
                expression_attribute_values[':result'] = result
            
            if error_message:
                update_expression += ", errorMessage = :error"
                expression_attribute_values[':error'] = error_message
            
            if metadata:
                for key, value in metadata.items():
                    update_expression += f", {key} = :{key}"
                    expression_attribute_values[f':{key}'] = value
            
            if status in ['completed', 'failed']:
                update_expression += ", completedAt = :completed_at"
                expression_attribute_values[':completed_at'] = datetime.utcnow().isoformat()
            
            self.tasks_table.update_item(
                Key={
                    'taskId': task_id,
                    'jobId': job_id
                },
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
        except Exception as e:
            logger.error(f"Unexpected error updating task {task_id}: {e}")
            return False
    
    async def increment_job_completed(self, job_id: str) -> bool:
        """
        Atomically increment completed task counter for a job
        """
        
        try:
            response = self.jobs_table.update_item(
                Key={'jobId': job_id},
                UpdateExpression="ADD completedTasks :increment SET updatedAt = :updated_at",
                ExpressionAttributeValues={
                    ':increment': 1,
                    ':updated_at': datetime.utcnow().isoformat()
                },
                ReturnValues="UPDATED_NEW"
            )
            
            completed = response['Attributes'].get('completedTasks', 0)
            logger.info(f"Job {job_id} completed tasks: {completed}")
            
            await self._check_job_completion(job_id)
            
            return True
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error incrementing completed for job {job_id}: {error_code}")
            return False
    
    async def increment_job_failed(self, job_id: str) -> bool:
        """
        Atomically increment failed task counter for a job
        """
        
        try:
            response = self.jobs_table.update_item(
                Key={'jobId': job_id},
                UpdateExpression="ADD failedTasks :increment SET updatedAt = :updated_at",
                ExpressionAttributeValues={
                    ':increment': 1,
                    ':updated_at': datetime.utcnow().isoformat()
                },
                ReturnValues="UPDATED_NEW"
            )
            
            failed = response['Attributes'].get('failedTasks', 0)
            logger.info(f"Job {job_id} failed tasks: {failed}")
            
            await self._check_job_completion(job_id)
            
            return True
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error incrementing failed for job {job_id}: {error_code}")
            return False
    
    async def _check_job_completion(self, job_id: str) -> None:
        """
        Check if all tasks for a job are complete and update job status
        """
        
        try:
            response = self.jobs_table.get_item(Key={'jobId': job_id})
            job = response.get('Item')
            
            if not job:
                logger.warning(f"Job {job_id} not found when checking completion")
                return
            
            total_tasks = job.get('totalTasks', 0)
            completed_tasks = job.get('completedTasks', 0)
            failed_tasks = job.get('failedTasks', 0)
            processed_tasks = completed_tasks + failed_tasks

            if processed_tasks >= total_tasks:
                if failed_tasks == total_tasks:
                    final_status = 'failed'
                elif failed_tasks > 0:
                    final_status = 'completed_with_errors'
                else:
                    final_status = 'completed'

                created_at_str = job.get('createdAt')
                job_duration_seconds = None
                throughput_tasks_per_second = None

                if created_at_str:
                    try:
                        created_at = datetime.fromisoformat(created_at_str)
                        now_dt = datetime.utcnow()
                        job_duration_seconds = (now_dt - created_at).total_seconds()
                        if job_duration_seconds > 0 and processed_tasks > 0:
                            throughput_tasks_per_second = processed_tasks / job_duration_seconds
                    except Exception:
                        pass

                now_iso = datetime.utcnow().isoformat()
                self.jobs_table.update_item(
                    Key={'jobId': job_id},
                    UpdateExpression="SET #status = :status, completedAt = :completed_at, updatedAt = :updated_at",
                    ExpressionAttributeNames={'#status': 'status'},
                    ExpressionAttributeValues={
                        ':status': final_status,
                        ':completed_at': now_iso,
                        ':updated_at': now_iso
                    }
                )

                if job_duration_seconds is not None:
                    throughput_str = f"{throughput_tasks_per_second:.2f}" if throughput_tasks_per_second else "unknown"
                    logger.info(
                        f"Job {job_id} summary: status={final_status}, total={total_tasks}, "
                        f"completed={completed_tasks}, failed={failed_tasks}, "
                        f"durationSeconds={job_duration_seconds:.2f}, "
                        f"throughputTasksPerSecond={throughput_str}"
                    )
                else:
                    logger.info(
                        f"Job {job_id} summary: status={final_status}, total={total_tasks}, "
                        f"completed={completed_tasks}, failed={failed_tasks}"
                    )

                await self._notify_job_completion(job_id, final_status, total_tasks, completed_tasks, failed_tasks)
                
        except Exception as e:
            logger.error(f"Error checking job completion for {job_id}: {e}")
    
    async def _notify_job_completion(
        self,
        job_id: str,
        status: str,
        total_tasks: int,
        completed_tasks: int,
        failed_tasks: int
    ) -> None:
        """
        Send job completion notification via WebSocket
        """
        
        try:
            from .notification_service import NotificationService
            
            notification_service = NotificationService()
            await notification_service.send_job_completed(
                job_id=job_id,
                total_tasks=total_tasks,
                completed_tasks=completed_tasks,
                failed_tasks=failed_tasks
            )
            
            logger.info(f"Sent job completion notification for {job_id}")
            
        except Exception as e:
            logger.error(f"Failed to send job completion notification: {e}")
