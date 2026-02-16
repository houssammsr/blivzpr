"""
WebSocket connection management service
Handles storing and retrieving connection data from DynamoDB
"""

import logging
from datetime import datetime, timedelta
from typing import Optional, Dict, Any
import boto3
from botocore.exceptions import ClientError
import os

logger = logging.getLogger(__name__)


class ConnectionService:
    """
    Service for managing WebSocket connections in DynamoDB
    """
    
    def __init__(self):
        self.dynamodb = boto3.resource('dynamodb')
        self.connections_table = self.dynamodb.Table(
            os.environ.get('DYNAMODB_CONNECTIONS_TABLE', 'websocket_connections')
        )
    
    async def store_connection(
        self,
        connection_id: str,
        user_id: str,
        job_id: Optional[str] = None,
        metadata: Dict[str, Any] = None
    ) -> bool:
        """
        Store WebSocket connection in DynamoDB
        
        Args:
            connection_id: WebSocket connection ID from API Gateway
            user_id: Authenticated user ID
            job_id: Optional job ID to associate with connection
            metadata: Additional connection metadata
            
        Returns:
            True if stored successfully
        """
        
        try:
            current_time = datetime.utcnow()
            ttl_expiration = current_time + timedelta(hours=2)  # Connections expire after 2 hours
            
            connection_item = {
                'connectionId': connection_id,
                'userId': user_id,
                'connectedAt': current_time.isoformat(),
                'ttlExpiration': int(ttl_expiration.timestamp()),
                'status': 'active'
            }
            
            # Add optional fields
            if job_id:
                connection_item['jobId'] = job_id
            
            if metadata:
                connection_item['metadata'] = metadata
            
            self.connections_table.put_item(Item=connection_item)
            
            logger.info(f"Stored connection {connection_id} for user {user_id}")
            return True
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error storing connection: {error_code}")
            return False
        except Exception as e:
            logger.error(f"Error storing connection: {e}")
            return False
    
    async def remove_connection(self, connection_id: str) -> bool:
        """
        Remove WebSocket connection from DynamoDB
        
        Args:
            connection_id: WebSocket connection ID
            
        Returns:
            True if removed successfully
        """
        
        try:
            self.connections_table.delete_item(
                Key={'connectionId': connection_id}
            )
            
            logger.info(f"Removed connection {connection_id}")
            return True
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error removing connection: {error_code}")
            return False
        except Exception as e:
            logger.error(f"Error removing connection: {e}")
            return False
    
    async def get_connection(self, connection_id: str) -> Optional[Dict[str, Any]]:
        """
        Retrieve connection details from DynamoDB
        
        Args:
            connection_id: WebSocket connection ID
            
        Returns:
            Connection data or None if not found
        """
        
        try:
            response = self.connections_table.get_item(
                Key={'connectionId': connection_id}
            )
            
            return response.get('Item')
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error getting connection: {error_code}")
            return None
    
    async def get_user_connections(self, user_id: str) -> list:
        """
        Get all active connections for a user
        
        Args:
            user_id: User ID
            
        Returns:
            List of connection IDs
        """
        
        try:
            # Query userId-index GSI
            response = self.connections_table.query(
                IndexName='userId-index',
                KeyConditionExpression='userId = :user_id',
                ExpressionAttributeValues={':user_id': user_id},
                FilterExpression='#status = :active',
                ExpressionAttributeNames={'#status': 'status'},
                ProjectionExpression='connectionId'
            )
            
            connections = [item['connectionId'] for item in response.get('Items', [])]
            logger.info(f"Found {len(connections)} active connections for user {user_id}")
            
            return connections
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error querying user connections: {error_code}")
            return []
    
    async def get_job_connections(self, job_id: str) -> list:
        """
        Get all active connections watching a specific job
        
        Args:
            job_id: Job ID
            
        Returns:
            List of connection IDs
        """
        
        try:
            # Query jobId-index GSI
            response = self.connections_table.query(
                IndexName='jobId-index',
                KeyConditionExpression='jobId = :job_id',
                ExpressionAttributeValues={':job_id': job_id},
                FilterExpression='#status = :active',
                ExpressionAttributeNames={'#status': 'status'},
                ProjectionExpression='connectionId'
            )
            
            connections = [item['connectionId'] for item in response.get('Items', [])]
            logger.info(f"Found {len(connections)} active connections for job {job_id}")
            
            return connections
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error querying job connections: {error_code}")
            return []
