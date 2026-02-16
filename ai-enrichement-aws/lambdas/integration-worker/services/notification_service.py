"""
Notification Service for sending WebSocket updates
"""

import json
import logging
from typing import Dict, Any, List
from decimal import Decimal

import boto3
from botocore.exceptions import ClientError

from utils.constants import get_config

logger = logging.getLogger(__name__)


def _json_default(obj: Any) -> Any:
    """JSON serializer for objects not serializable by default"""
    if isinstance(obj, Decimal):
        if obj == obj.to_integral_value():
            return int(obj)
        return float(obj)
    raise TypeError(f"Object of type {type(obj).__name__} is not JSON serializable")


class NotificationService:
    """
    Service for sending WebSocket notifications via API Gateway Management API
    """
    
    def __init__(self):
        self.dynamodb = boto3.resource('dynamodb', region_name=get_config('AWS_REGION'))
        self.connections_table = self.dynamodb.Table(get_config('DYNAMODB_CONNECTIONS_TABLE'))
        
        websocket_url = get_config('WEBSOCKET_API_URL')
        
        if not websocket_url:
            raise ValueError("WEBSOCKET_API_URL environment variable not configured")
        
        if websocket_url.startswith('wss://'):
            management_url = websocket_url.replace('wss://', 'https://')
        else:
            management_url = websocket_url
        
        self.api_gateway = boto3.client(
            'apigatewaymanagementapi',
            endpoint_url=management_url
        )
        
        logger.info(f"WebSocket notification service initialized: {management_url}")
    
    async def close(self):
        """Cleanup (no-op for boto3 clients)"""
        pass
    
    async def _get_connections_for_job(self, job_id: str) -> List[str]:
        """Get all WebSocket connection IDs for a job"""
        try:
            response = self.connections_table.query(
                IndexName='jobId-index',
                KeyConditionExpression='jobId = :jid',
                ExpressionAttributeValues={':jid': job_id}
            )
            return [item['connectionId'] for item in response.get('Items', [])]
        except Exception as e:
            logger.error(f"Failed to get connections for job {job_id}: {e}")
            return []
    
    async def _send_to_connection(self, connection_id: str, data: Dict[str, Any]) -> bool:
        """Send data to a specific WebSocket connection"""
        try:
            self.api_gateway.post_to_connection(
                ConnectionId=connection_id,
                Data=json.dumps(data, default=_json_default).encode('utf-8')
            )
            return True
        except ClientError as e:
            error_code = e.response.get('Error', {}).get('Code', '')
            if error_code == 'GoneException':
                logger.info(f"Connection {connection_id} is gone, removing from table")
                try:
                    self.connections_table.delete_item(Key={'connectionId': connection_id})
                except Exception:
                    pass
            else:
                logger.error(f"Failed to send to connection {connection_id}: {e}")
            return False
        except Exception as e:
            logger.error(f"Failed to send to connection {connection_id}: {e}")
            return False
    
    async def _broadcast_to_job(self, job_id: str, data: Dict[str, Any]):
        """Broadcast data to all connections for a job"""
        connections = await self._get_connections_for_job(job_id)
        for conn_id in connections:
            await self._send_to_connection(conn_id, data)
    
    async def send_task_started(self, job_id: str, task_id: str):
        """Notify that a task has started processing"""
        await self._broadcast_to_job(job_id, {
            'type': 'task_started',
            'jobId': job_id,
            'taskId': task_id,
        })
    
    async def send_task_completed(
        self,
        job_id: str,
        task_id: str,
        row_id: str,
        column_key: str,
        result: Dict[str, Any]
    ):
        """Notify that a task has completed successfully"""
        await self._broadcast_to_job(job_id, {
            'type': 'task_completed',
            'jobId': job_id,
            'taskId': task_id,
            'rowId': row_id,
            'columnKey': column_key,
            'result': result,
        })
    
    async def send_task_failed(
        self,
        job_id: str,
        task_id: str,
        error: str
    ):
        """Notify that a task has failed"""
        await self._broadcast_to_job(job_id, {
            'type': 'task_failed',
            'jobId': job_id,
            'taskId': task_id,
            'error': error,
        })
    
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
        await self._broadcast_to_job(job_id, message)
        return {'success': 1, 'failed': 0}
