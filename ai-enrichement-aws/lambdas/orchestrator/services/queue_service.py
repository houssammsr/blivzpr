"""
Queue service for sending enrichment tasks to SQS
Handles batch message sending and error handling
"""

import json
import logging
import uuid
from datetime import datetime
from typing import List, Dict, Any, Tuple
import boto3
from botocore.exceptions import ClientError

from models.request_models import EnrichmentRequest
from models.user import AuthenticatedUser
from utils.constants import get_config, LIMITS
from utils.errors import QueueError

logger = logging.getLogger(__name__)


class QueueService:
    """
    Service for sending enrichment tasks to SQS in batches
    Supports routing to different queues based on task type
    """
    
    def __init__(self):
        self.sqs = boto3.client(
            'sqs',
            region_name=get_config('AWS_REGION')
        )
        self.queue_url = get_config('SQS_QUEUE_URL')
        self.http_api_queue_url = get_config('HTTP_API_SQS_QUEUE_URL')
        self.integration_queue_url = get_config('INTEGRATION_SQS_QUEUE_URL')
    
    def _get_queue_url_for_task_type(self, task_type: str) -> str:
        """Get the appropriate SQS queue URL based on task type"""
        if task_type == 'http_api':
            return self.http_api_queue_url
        if task_type == 'integration':
            return self.integration_queue_url
        return self.queue_url
    
    async def queue_tasks(
        self,
        job_id: str,
        task_ids: List[str],
        user: AuthenticatedUser,
        request: EnrichmentRequest,
        user_api_key: str = None,
        user_brave_api_key: str = None,
        user_tavily_api_key: str = None
    ) -> Tuple[int, int, List[str]]:
        """
        Queue all tasks for a job to SQS in batches
        
        Args:
            job_id: Job identifier
            task_ids: List of task IDs to queue
            user: Authenticated user
            request: Original enrichment request
            user_api_key: Optional decrypted user API key for the AI provider
            user_brave_api_key: Optional decrypted user Brave Search API key (for Eagle tasks)
            user_tavily_api_key: Optional decrypted user Tavily API key (for Hawk tasks)
            
        Returns:
            Tuple of (successful_count, failed_count)
            
        Raises:
            QueueError: If all messages fail to send
        """
        
        logger.info(f"Queuing {len(task_ids)} tasks for job {job_id}")
        
        # Prepare SQS messages
        # Note: We need to match task_ids with rows that weren't skipped
        # This assumes task_ids are in the same order as non-skipped rows
        messages = []
        task_index = 0  # Track which task we're processing
        
        for row in request.rows:
            # Skip rows that don't have corresponding tasks (were filtered out in TaskService)
            if task_index >= len(task_ids):
                break
                
            # For AI/research and http_api tasks, verify we have valid template data
            if request.taskType in ['raven', 'falcon', 'falcon_v2', 'aitext', 'eagle', 'hawk', 'scrape_answer', 'http_api', 'integration'] and (
                (request.sourceColumns and len(request.sourceColumns) > 0) or (request.prompt and '{{' in request.prompt)
            ):
                from utils.template import validate_template_variables, resolve_prompt_template
                
                if not validate_template_variables(request.prompt, request.sourceColumns, row.data):
                    continue  # Skip this row, it was filtered out in TaskService
                
                resolved_prompt, template_variables = resolve_prompt_template(
                    template=request.prompt,
                    row_data=row.data,
                    source_columns=request.sourceColumns
                )
                
                if not resolved_prompt.strip() or not any(template_variables.values()):
                    continue  # Skip this row, it was filtered out in TaskService
            else:
                resolved_prompt = request.prompt
                template_variables = {}
            
            task_id = task_ids[task_index]
            task_index += 1
            
            message = {
                'Id': task_id,  # SQS batch message ID
                'MessageBody': json.dumps({
                    'jobId': job_id,
                    'taskId': task_id,
                    'taskType': request.taskType,
                    'rowId': row.rowId,
                    'rowIndex': row.rowIndex,  # Row index for ordered results
                    'userId': user.id,
                    'listId': request.listId,
                    'columnKey': request.columnKey,
                    'payload': {
                        'originalPrompt': request.prompt,  # Original template
                        'resolvedPrompt': resolved_prompt,  # Resolved prompt for processing
                        'templateVariables': template_variables,  # Template variable values
                        'sourceColumns': request.sourceColumns or {},  # Template mapping
                        'rowData': row.data,
                        'batchSize': request.batchSize or LIMITS['DEFAULT_BATCH_SIZE'],
                        'priority': request.priority or 'medium',
                        'webhookUrl': request.webhookUrl
                    },
                    'aiConfig': {
                        'provider': request.aiProvider,
                        'defaultModel': request.defaultModel,
                        'fastModel': request.fastModel,
                        'reasoningModel': request.reasoningModel,
                        'useBYOK': request.useBYOK,  # BYOK flag for worker
                        'userApiKey': user_api_key,  # Decrypted user API key (None if using system key or BYOK=False)
                        'userBraveApiKey': user_brave_api_key,  # Decrypted user Brave API key (for Eagle tasks)
                        'userTavilyApiKey': user_tavily_api_key  # Decrypted user Tavily API key (for Hawk tasks)
                    },
                    'httpApiConfig': request.httpApiConfig if request.taskType == 'http_api' else None,
                    'connectionId': request.connectionId if request.taskType == 'http_api' else None,
                    'integrationConfig': request.integrationConfig if request.taskType == 'integration' else None,
                    'submittedAt': datetime.utcnow().isoformat(),
                    'attemptNumber': 1,
                    'metadata': {
                        'userEmail': user.email,
                        'sessionId': user.session_id
                    }
                }),
                'MessageAttributes': {
                    'TaskType': {
                        'StringValue': request.taskType,
                        'DataType': 'String'
                    },
                    'Priority': {
                        'StringValue': request.priority or 'medium',
                        'DataType': 'String'
                    },
                    'JobId': {
                        'StringValue': job_id,
                        'DataType': 'String'
                    },
                    'UserId': {
                        'StringValue': user.id,
                        'DataType': 'String'
                    }
                }
            }
            
            messages.append(message)
        
        # Determine which queue to use based on task type
        target_queue_url = self._get_queue_url_for_task_type(request.taskType)
        
        # Send messages in batches
        try:
            successful_count, failed_count, successful_task_ids = await self._send_messages_batch(messages, target_queue_url)
            
            logger.info(f"Queued tasks for job {job_id}: {successful_count} successful, {failed_count} failed")
            
            # If all messages failed, raise an error
            if successful_count == 0 and failed_count > 0:
                raise QueueError(f"Failed to queue any tasks for job {job_id}")
            
            return successful_count, failed_count, successful_task_ids
            
        except Exception as e:
            logger.error(f"Error queuing tasks for job {job_id}: {e}")
            raise QueueError(f"Failed to queue tasks: {str(e)}")
    
    async def _send_messages_batch(self, messages: List[Dict[str, Any]], queue_url: str = None) -> Tuple[int, int, List[str]]:
        """
        Send messages to SQS in batches of 10 (SQS limit)
        
        Args:
            messages: List of SQS message objects
            queue_url: Target queue URL (defaults to self.queue_url)
            
        Returns:
            Tuple of (successful_count, failed_count, successful_task_ids)
        """
        
        target_queue = queue_url or self.queue_url
        batch_size = LIMITS['SQS_BATCH_SIZE']  # 10
        total_successful = 0
        total_failed = 0
        successful_task_ids: List[str] = []
        
        for i in range(0, len(messages), batch_size):
            batch = messages[i:i + batch_size]
            
            try:
                response = self.sqs.send_message_batch(
                    QueueUrl=target_queue,
                    Entries=batch
                )
                
                # Count results
                successful = len(response.get('Successful', []))
                failed = len(response.get('Failed', []))

                # Track which taskIds succeeded so caller can mark them enqueued
                for item in response.get('Successful', []):
                    task_id = item.get('Id')
                    if task_id:
                        successful_task_ids.append(task_id)
                
                total_successful += successful
                total_failed += failed
                
                logger.info(f"SQS batch {i//batch_size + 1}: {successful} successful, {failed} failed")
                
                # Log failed messages for debugging
                if response.get('Failed'):
                    for failure in response['Failed']:
                        logger.error(f"SQS message failed - ID: {failure['Id']}, Code: {failure['Code']}, Message: {failure['Message']}")
                
            except ClientError as e:
                error_code = e.response['Error']['Code']
                logger.error(f"SQS batch send error: {error_code}")
                total_failed += len(batch)
            except Exception as e:
                logger.error(f"Unexpected error sending SQS batch: {e}")
                total_failed += len(batch)
        
        return total_successful, total_failed, successful_task_ids
    
    async def send_single_message(
        self,
        job_id: str,
        task_id: str,
        message_body: Dict[str, Any],
        delay_seconds: int = None
    ) -> bool:
        """
        Send a single message to SQS (for retries or individual tasks)
        
        Args:
            job_id: Job identifier
            task_id: Task identifier
            message_body: Message payload
            delay_seconds: Optional delay before message becomes visible
            
        Returns:
            True if message sent successfully
        """
        
        try:
            target_queue_url = self._get_queue_url_for_task_type(message_body.get('taskType', 'enrichment'))
            send_params = {
                'QueueUrl': target_queue_url,
                'MessageBody': json.dumps(message_body),
                'MessageAttributes': {
                    'TaskType': {
                        'StringValue': message_body.get('taskType', 'enrichment'),
                        'DataType': 'String'
                    },
                    'JobId': {
                        'StringValue': job_id,
                        'DataType': 'String'
                    },
                    'TaskId': {
                        'StringValue': task_id,
                        'DataType': 'String'
                    }
                }
            }
            
            if delay_seconds is not None:
                send_params['DelaySeconds'] = delay_seconds
            
            response = self.sqs.send_message(**send_params)
            
            logger.info(f"Sent single message for task {task_id} - MessageId: {response['MessageId']}")
            return True
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"Failed to send single SQS message for task {task_id}: {error_code}")
            return False
        except Exception as e:
            logger.error(f"Unexpected error sending single SQS message: {e}")
            return False
    
    async def get_queue_attributes(self) -> Dict[str, str]:
        """
        Get SQS queue attributes for monitoring
        
        Returns:
            Dictionary of queue attributes
        """
        
        try:
            response = self.sqs.get_queue_attributes(
                QueueUrl=self.queue_url,
                AttributeNames=[
                    'ApproximateNumberOfMessages',
                    'ApproximateNumberOfMessagesNotVisible',
                    'ApproximateNumberOfMessagesDelayed'
                ]
            )
            
            attributes = response.get('Attributes', {})
            logger.info(f"Queue attributes: {attributes}")
            
            return attributes
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"Failed to get queue attributes: {error_code}")
            return {}
    
    async def create_retry_message(
        self,
        original_message: Dict[str, Any],
        retry_count: int,
        delay_seconds: int = 60
    ) -> Dict[str, Any]:
        """
        Create a retry message with updated attempt information
        
        Args:
            original_message: Original failed message
            retry_count: Current retry attempt number
            delay_seconds: Delay before retry becomes visible
            
        Returns:
            Modified message for retry
        """
        
        retry_message = original_message.copy()
        retry_message['attemptNumber'] = retry_count + 1
        retry_message['retriedAt'] = datetime.utcnow().isoformat()
        retry_message['originalSubmittedAt'] = original_message.get('submittedAt')
        
        logger.info(f"Created retry message for task {original_message['taskId']} - attempt {retry_count + 1}")
        
        return retry_message
    
    def calculate_exponential_backoff(self, retry_count: int, base_delay: int = 60) -> int:
        """
        Calculate exponential backoff delay for retries
        
        Args:
            retry_count: Number of previous retry attempts
            base_delay: Base delay in seconds
            
        Returns:
            Delay in seconds (capped at 15 minutes for SQS limit)
        """
        
        # Exponential backoff: base_delay * (2 ^ retry_count)
        delay = base_delay * (2 ** retry_count)
        
        # Cap at 15 minutes (SQS maximum)
        max_delay = 15 * 60
        delay = min(delay, max_delay)
        
        logger.info(f"Calculated backoff delay for retry {retry_count}: {delay} seconds")
        
        return delay
