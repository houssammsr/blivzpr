"""
WebSocket Disconnect Lambda Function  

Handles WebSocket connection cleanup:
1. Removes connection from DynamoDB
2. Logs disconnect event
"""

import json
import logging
import asyncio
from typing import Dict, Any
import boto3
import os

# Configure logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)


def lambda_handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    """
    WebSocket $disconnect handler
    
    Args:
        event: API Gateway WebSocket event  
        context: Lambda context
        
    Returns:
        WebSocket response
    """
    
    connection_id = event['requestContext']['connectionId']
    request_id = context.aws_request_id
    
    logger.info(f"[{request_id}] WebSocket disconnect request: {connection_id}")
    
    # Run async handler
    return asyncio.run(handle_disconnect(connection_id, request_id))


async def handle_disconnect(connection_id: str, request_id: str) -> Dict[str, Any]:
    """
    Async handler for WebSocket disconnection
    """
    
    try:
        # Initialize DynamoDB client
        dynamodb = boto3.resource('dynamodb')
        connections_table = dynamodb.Table(
            os.environ.get('DYNAMODB_CONNECTIONS_TABLE', 'websocket_connections')
        )
        
        # Delete connection from DynamoDB
        connections_table.delete_item(
            Key={'connectionId': connection_id}
        )
        
        logger.info(f"[{request_id}] Connection {connection_id} removed from DynamoDB")
        
        return {
            'statusCode': 200
        }
        
    except Exception as e:
        logger.error(f"[{request_id}] Error in WebSocket disconnect: {str(e)}", exc_info=True)
        
        # Still return 200 - don't want to block disconnection
        # Connection will be cleaned up by TTL if DynamoDB delete fails
        return {
            'statusCode': 200
        }
