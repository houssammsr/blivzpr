"""
Notification service for sending WebSocket updates to connected clients
Uses shared WebSocket client from ai-enrichement-aws/shared/
"""

import logging
import boto3
from typing import Dict, Any, List, Optional
from botocore.exceptions import ClientError
from decimal import Decimal

from utils.constants import get_config

logger = logging.getLogger(__name__)


class NotificationService:
    """
    Service for sending real-time updates via WebSocket API Gateway
    """
    
    def __init__(self):
        self.dynamodb = boto3.resource('dynamodb')
        self.connections_table = self.dynamodb.Table(
            get_config('DYNAMODB_CONNECTIONS_TABLE')
        )
        
        # Initialize WebSocket management client
        websocket_url = get_config('WEBSOCKET_API_URL')
        
        # Convert wss:// to https:// for management API. The apigatewaymanagementapi
        # client will automatically target the /@connections/{connectionId} path.
        if websocket_url.startswith('wss://'):
            management_url = websocket_url.replace('wss://', 'https://')
        else:
            management_url = websocket_url

        self.apigateway_client = boto3.client(
            'apigatewaymanagementapi',
            endpoint_url=management_url
        )
        
        logger.info(f"WebSocket notification service initialized: {management_url}")
    
    async def get_job_connections(self, job_id: str) -> List[str]:
        """
        Get all active WebSocket connections for a specific job
        Uses jobId-index GSI
        
        Args:
            job_id: Job identifier
            
        Returns:
            List of connection IDs
        """
        
        try:
            response = self.connections_table.query(
                IndexName='jobId-index',
                KeyConditionExpression='jobId = :job_id',
                ExpressionAttributeValues={':job_id': job_id}
            )
            
            connections = response.get('Items', [])
            connection_ids = [conn['connectionId'] for conn in connections]
            
            logger.info(f"Found {len(connection_ids)} connections for job {job_id}")
            return connection_ids
            
        except ClientError as e:
            logger.error(f"Error querying job connections: {e}")
            return []
    
    async def send_message(
        self,
        connection_id: str,
        message: Dict[str, Any]
    ) -> bool:
        """
        Send message to a specific WebSocket connection
        
        Args:
            connection_id: WebSocket connection ID
            message: Message data (will be JSON serialized)
            
        Returns:
            True if sent successfully
        """
        
        try:
            import json
            
            def _json_default(obj):
                if isinstance(obj, Decimal):
                    # DynamoDB numbers are Decimals; convert to float for JSON
                    return float(obj)
                raise TypeError(f"Object of type {type(obj).__name__} is not JSON serializable")
            
            self.apigateway_client.post_to_connection(
                ConnectionId=connection_id,
                Data=json.dumps(message, default=_json_default).encode('utf-8')
            )
            
            logger.debug(f"Message sent to connection {connection_id}")
            return True
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            
            if error_code == 'GoneException':
                # Connection is stale - remove from DynamoDB
                logger.warning(f"Connection {connection_id} is stale - removing")
                await self._remove_stale_connection(connection_id)
                return False
            else:
                error_message = e.response['Error'].get('Message', str(e))
                request_id = e.response.get('ResponseMetadata', {}).get('RequestId', 'unknown')
                logger.error(
                    f"Error sending to {connection_id}: {error_code} - {error_message} (RequestId: {request_id})"
                )
                return False
        
        except Exception as e:
            logger.error(f"Unexpected error sending message: {e}")
            return False
    
    async def broadcast_to_job(
        self,
        job_id: str,
        message: Dict[str, Any]
    ) -> Dict[str, int]:
        """
        Broadcast message to all connections watching a job
        
        Args:
            job_id: Job identifier
            message: Message to broadcast
            
        Returns:
            Dict with success and failed counts
        """
        
        connection_ids = await self.get_job_connections(job_id)
        
        if not connection_ids:
            logger.debug(f"No connections to notify for job {job_id}")
            return {'success': 0, 'failed': 0}
        
        success_count = 0
        failed_count = 0
        
        for connection_id in connection_ids:
            result = await self.send_message(connection_id, message)
            if result:
                success_count += 1
            else:
                failed_count += 1
        
        logger.info(f"Broadcast to job {job_id}: {success_count} success, {failed_count} failed")
        
        return {'success': success_count, 'failed': failed_count}
    
    async def send_task_started(
        self,
        job_id: str,
        task_id: str
    ) -> Dict[str, int]:
        """
        Notify that a task has started processing
        """
        
        from datetime import datetime
        
        message = {
            'type': 'task_started',
            'jobId': job_id,
            'taskId': task_id,
            'status': 'processing',
            'timestamp': datetime.utcnow().isoformat()
        }
        
        return await self.broadcast_to_job(job_id, message)
    
    async def send_task_completed(
        self,
        job_id: str,
        task_id: str,
        row_id: str,
        column_key: str,
        result: Dict[str, Any]
    ) -> Dict[str, int]:
        """
        Notify that a task has completed successfully
        
        Args:
            job_id: Job identifier
            task_id: Task identifier
            row_id: Row that was enriched
            column_key: Column that was updated
            result: Enrichment result with value and sources
        """
        
        from datetime import datetime
        
        message = {
            'type': 'task_completed',
            'jobId': job_id,
            'taskId': task_id,
            'rowId': row_id,
            'columnKey': column_key,
            'status': 'completed',
            'result': result,
            'timestamp': datetime.utcnow().isoformat()
        }
        
        logger.info(f"Notifying task completion for {task_id} in job {job_id}")
        return await self.broadcast_to_job(job_id, message)

    async def send_task_update(
        self,
        job_id: str,
        task_id: str,
        row_id: str,
        column_key: str,
        status: str,
        result: Dict[str, Any]
    ) -> Dict[str, int]:
        from datetime import datetime

        message = {
            'type': 'task_update',
            'jobId': job_id,
            'taskId': task_id,
            'rowId': row_id,
            'columnKey': column_key,
            'status': status,
            'result': result,
            'timestamp': datetime.utcnow().isoformat()
        }

        logger.info(f"Notifying task update for {task_id} in job {job_id}")
        return await self.broadcast_to_job(job_id, message)
    
    async def send_task_failed(
        self,
        job_id: str,
        task_id: str,
        error: str
    ) -> Dict[str, int]:
        """
        Notify that a task has failed
        """
        
        from datetime import datetime
        
        message = {
            'type': 'task_failed',
            'jobId': job_id,
            'taskId': task_id,
            'status': 'failed',
            'error': error,
            'timestamp': datetime.utcnow().isoformat()
        }
        
        logger.info(f"Notifying task failure for {task_id} in job {job_id}")
        return await self.broadcast_to_job(job_id, message)
    
    async def send_job_progress(
        self,
        job_id: str,
        completed_tasks: int,
        total_tasks: int,
        failed_tasks: int = 0
    ) -> Dict[str, int]:
        """
        Send job progress update
        """
        
        from datetime import datetime
        
        percentage = int((completed_tasks / total_tasks * 100)) if total_tasks > 0 else 0
        
        message = {
            'type': 'job_progress',
            'jobId': job_id,
            'progress': {
                'completed': completed_tasks,
                'total': total_tasks,
                'failed': failed_tasks,
                'percentage': percentage
            },
            'timestamp': datetime.utcnow().isoformat()
        }
        
        return await self.broadcast_to_job(job_id, message)
    
    async def send_job_completed(
        self,
        job_id: str,
        total_tasks: int,
        completed_tasks: int,
        failed_tasks: int
    ) -> Dict[str, int]:
        """
        Notify that entire job has completed
        """
        
        from datetime import datetime
        
        message = {
            'type': 'job_completed',
            'jobId': job_id,
            'status': 'completed',
            'summary': {
                'total': total_tasks,
                'completed': completed_tasks,
                'failed': failed_tasks
            },
            'timestamp': datetime.utcnow().isoformat()
        }
        
        logger.info(f"Notifying job completion for {job_id}")
        return await self.broadcast_to_job(job_id, message)
    
    async def _remove_stale_connection(self, connection_id: str) -> None:
        """
        Remove stale connection from DynamoDB
        """
        
        try:
            self.connections_table.delete_item(
                Key={'connectionId': connection_id}
            )
            logger.info(f"Removed stale connection {connection_id}")
        except Exception as e:
            logger.error(f"Failed to remove stale connection: {e}")

