"""WebSocket Connect Lambda Function

Handles WebSocket connection establishment:
1. Validates user authentication from query parameters
2. Stores connection in DynamoDB 
3. Accepts or rejects connection based on auth
"""

import json
import logging
import asyncio
from typing import Dict, Any

from services.auth_service import WebSocketAuthService
from services.connection_service import ConnectionService

# Configure logging
logger = logging.getLogger() 
logger.setLevel(logging.INFO)


def lambda_handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    """
    WebSocket $connect handler
    
    Args:
        event: API Gateway WebSocket event
        context: Lambda context
        
    Returns:
        WebSocket response (200 = accept, 401 = reject)
    """
    
    connection_id = event['requestContext']['connectionId']
    request_id = context.aws_request_id
    
    logger.info(f"[{request_id}] WebSocket connection request: {connection_id}")
    
    # Run async handler
    return asyncio.run(handle_connect(event, connection_id, request_id))


async def handle_connect(event: Dict[str, Any], connection_id: str, request_id: str) -> Dict[str, Any]:
    """
    Async handler for WebSocket connection
    """
    
    auth_service = WebSocketAuthService()
    connection_service = ConnectionService()
    
    try:
        # 1. Extract query parameters
        query_params = event.get('queryStringParameters') or {}
        token = query_params.get('token')
        job_id = query_params.get('jobId')
        
        if not token:
            logger.error(f"[{request_id}] Missing auth token in query parameters")
            return {
                'statusCode': 401,
                'body': json.dumps({'error': 'Missing authentication token'})
            }
        
        logger.info(f"[{request_id}] Authenticating connection for jobId: {job_id}")
        
        # 2. Validate better-auth session token
        user = await auth_service.validate_session_token(token)
        
        if not user:
            logger.error(f"[{request_id}] Authentication failed - invalid or expired token")
            return {
                'statusCode': 401,
                'body': json.dumps({'error': 'Invalid or expired session'})
            }
        
        logger.info(f"[{request_id}] User authenticated: {user.email} (ID: {user.id})")
        
        # 3. Store connection in DynamoDB
        metadata = {
            'userEmail': user.email,
            'userName': user.name or '',
            'requestId': request_id
        }
        
        success = await connection_service.store_connection(
            connection_id=connection_id,
            user_id=user.id,
            job_id=job_id,
            metadata=metadata
        )
        
        if not success:
            logger.error(f"[{request_id}] Failed to store connection in DynamoDB")
            return {
                'statusCode': 500,
                'body': json.dumps({'error': 'Failed to store connection'})
            }
        
        logger.info(f"[{request_id}] Connection {connection_id} established for user {user.email}")
        
        # Accept connection
        return {
            'statusCode': 200
        }
        
    except Exception as e:
        logger.error(f"[{request_id}] Error in WebSocket connect: {str(e)}", exc_info=True)
        
        # Reject connection on any error
        return {
            'statusCode': 500,
            'body': json.dumps({'error': 'Internal server error'})
        }
        
    finally:
        # Cleanup database connections
        await auth_service.cleanup()
