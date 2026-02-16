"""
Orchestrator Lambda Function

Handles job submission requests:
1. Validates user authentication with better-auth session
2. Creates job and task records in DynamoDB  
3. Queues tasks to SQS
4. Returns job ID to client
"""

import json
import logging
import asyncio
from typing import Dict, Any
from datetime import datetime
from pydantic import ValidationError as PydanticValidationError

# Import our services and models
from services.auth_service import AuthService
from services.job_service import JobService
from services.task_service import TaskService
from services.queue_service import QueueService
from services.api_key_service import ApiKeyService
from models.request_models import EnrichmentRequest
from models.response_models import JobResponse, ErrorResponse, ValidationErrorResponse
from utils.errors import AuthenticationError, AuthorizationError, DatabaseError, QueueError
from utils.constants import HTTP_STATUS, ERROR_CODES, get_config

# Configure logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)


def lambda_handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    """
    API Gateway handler for job submission and health checks
    
    Note: Lambda doesn't support async handlers natively, so we use asyncio.run()
    to execute async operations.
    
    Args:
        event: API Gateway event 
        context: Lambda context
        
    Returns:
        API Gateway response
    """
    
    request_id = context.aws_request_id
    route_key = event.get('routeKey', '')
    http_method = event.get('requestContext', {}).get('http', {}).get('method', 'POST')
    
    logger.info(f"[{request_id}] Orchestrator Lambda started - Route: {route_key}, Method: {http_method}")
    
    # Handle health check endpoint (no async needed)
    if route_key == 'GET /api/health' or (http_method == 'GET' and '/health' in event.get('rawPath', '')):
        logger.info(f"[{request_id}] Health check requested")
        return {
            'statusCode': HTTP_STATUS['OK'],
            'headers': {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            'body': json.dumps({
                'status': 'healthy',
                'service': 'orchestrator-lambda',
                'version': '1.0.0',
                'timestamp': datetime.utcnow().isoformat(),
                'requestId': request_id
            })
        }
    
    # Run async handler using asyncio.run()
    return asyncio.run(async_handler(event, context, request_id))


async def async_handler(event: Dict[str, Any], context: Any, request_id: str) -> Dict[str, Any]:
    """
    Async handler for processing enrichment requests
    Called by lambda_handler via asyncio.run()
    """
    
    try:
        # 1. Extract Authorization header
        headers = event.get('headers', {})
        authorization = headers.get('authorization') or headers.get('Authorization')
        
        if not authorization:
            logger.error(f"[{request_id}] No authorization header provided")
            return create_error_response(
                HTTP_STATUS['UNAUTHORIZED'],
                "Authorization header required",
                ERROR_CODES['INVALID_SESSION'],
                request_id
            )
        
        # 2. Parse request body
        try:
            body = event.get('body', '{}')
            if isinstance(body, str):
                request_data = json.loads(body)
            else:
                request_data = body
                
            logger.info(f"[{request_id}] Parsing enrichment request with {len(request_data.get('rows', []))} rows")
            
        except json.JSONDecodeError as e:
            logger.error(f"[{request_id}] Invalid JSON in request body: {e}")
            return create_error_response(
                HTTP_STATUS['BAD_REQUEST'],
                "Invalid JSON in request body",
                ERROR_CODES['VALIDATION_ERROR'],
                request_id
            )
        
        # 3. Validate request model
        try:
            enrichment_request = EnrichmentRequest(**request_data)
            logger.info(f"[{request_id}] Request validation successful - listId: {enrichment_request.listId}, taskType: {enrichment_request.taskType}")
            
        except PydanticValidationError as e:
            logger.error(f"[{request_id}] Request validation failed: {e}")
            return create_validation_error_response(e, request_id)
        
        # 4. Authenticate user and validate list access
        auth_service = AuthService()
        user = await auth_service.authenticate_request(authorization, enrichment_request.listId)
        
        logger.info(f"[{request_id}] Authentication successful for user: {user.email}")
        
        # 4.5. Fetch user's API key ONLY if BYOK is enabled
        # If useBYOK=False, we skip fetching user's key and use system API keys from Secrets Manager
        api_key_service = ApiKeyService()
        user_api_key = None
        user_brave_api_key = None
        user_tavily_api_key = None
        
        if enrichment_request.useBYOK and enrichment_request.aiProvider:
            # BYOK mode: Fetch and decrypt user's API key
            logger.info(f"[{request_id}] BYOK enabled - fetching user's {enrichment_request.aiProvider} API key")
            try:
                user_api_key = await api_key_service.get_user_api_key(
                    user_id=user.id,
                    service_name=enrichment_request.aiProvider
                )
                
                if user_api_key:
                    logger.info(f"[{request_id}] BYOK: Using user's {enrichment_request.aiProvider} API key")
                else:
                    logger.warning(f"[{request_id}] BYOK enabled but no API key found for {enrichment_request.aiProvider} - will fall back to system key")
            except Exception as e:
                logger.warning(f"[{request_id}] BYOK: Failed to fetch user API key: {e} - will fall back to system key")
                user_api_key = None

            if enrichment_request.aiProvider == 'deepseek' and not user_api_key:
                return create_error_response(
                    HTTP_STATUS['BAD_REQUEST'],
                    "DeepSeek (BYOK) is enabled but no DeepSeek API key is configured. Add a DeepSeek key in Settings → API Keys, or disable BYOK.",
                    ERROR_CODES['VALIDATION_ERROR'],
                    request_id
                )
        else:
            # Non-BYOK mode: Use system API keys from AWS Secrets Manager
            logger.info(f"[{request_id}] BYOK disabled - using system API key for {enrichment_request.aiProvider}")
        
        # 4.6. For Eagle tasks, always fetch user's Brave Search API key
        if enrichment_request.taskType == 'eagle':
            logger.info(f"[{request_id}] Eagle task - fetching user's Brave Search API key")
            try:
                user_brave_api_key = await api_key_service.get_user_api_key(
                    user_id=user.id,
                    service_name='brave'
                )
                
                if user_brave_api_key:
                    logger.info(f"[{request_id}] Eagle: Using user's Brave Search API key")
                else:
                    logger.warning(f"[{request_id}] Eagle: No Brave API key found for user - Eagle research may fail")
            except Exception as e:
                logger.warning(f"[{request_id}] Eagle: Failed to fetch Brave API key: {e}")
                user_brave_api_key = None

        # 4.7. For Hawk tasks, always fetch user's Tavily API key
        if enrichment_request.taskType == 'hawk':
            logger.info(f"[{request_id}] Hawk task - fetching user's Tavily API key")
            try:
                user_tavily_api_key = await api_key_service.get_user_api_key(
                    user_id=user.id,
                    service_name='tavily'
                )

                if user_tavily_api_key:
                    logger.info(f"[{request_id}] Hawk: Using user's Tavily API key")
                else:
                    logger.warning(f"[{request_id}] Hawk: No Tavily API key found for user - Hawk research may fail")
            except Exception as e:
                logger.warning(f"[{request_id}] Hawk: Failed to fetch Tavily API key: {e}")
                user_tavily_api_key = None

        # 5. Create job in DynamoDB
        job_service = JobService()
        job_id = await job_service.create_job(user, enrichment_request, request_id)
        
        logger.info(f"[{request_id}] Job created: {job_id}")
        
        # 6. Create tasks in DynamoDB (batch operation)
        task_service = TaskService()
        task_ids = await task_service.create_tasks_batch(job_id, user, enrichment_request)
        
        # Validate that we have tasks to process
        if not task_ids or len(task_ids) == 0:
            logger.error(f"[{request_id}] No valid tasks created - all rows skipped")
            await job_service.update_job_status(job_id, 'failed')
            return create_error_response(
                HTTP_STATUS['BAD_REQUEST'],
                "No valid tasks created. Please check your template variables and row data.",
                ERROR_CODES['VALIDATION_ERROR'],
                request_id
            )
        
        # Check if any rows were skipped
        skipped_count = len(enrichment_request.rows) - len(task_ids)
        if skipped_count > 0:
            logger.warning(f"[{request_id}] {skipped_count} rows skipped due to missing template data")
        
        logger.info(f"[{request_id}] Created {len(task_ids)} tasks for job {job_id}")
        
        # 7. Queue tasks to SQS (progressive dispatch: initial window only)
        if enrichment_request.taskType == 'http_api':
            dispatch_window_size = int(
                get_config(
                    'HTTP_API_JOB_DISPATCH_WINDOW_SIZE',
                    get_config('JOB_DISPATCH_WINDOW_SIZE', '25')
                )
            )
        else:
            dispatch_window_size = int(get_config('JOB_DISPATCH_WINDOW_SIZE', '25'))
        initial_task_ids = task_ids[:dispatch_window_size]

        queue_service = QueueService()
        successful_count, failed_count, successful_task_ids = await queue_service.queue_tasks(
            job_id, initial_task_ids, user, enrichment_request, user_api_key, user_brave_api_key, user_tavily_api_key
        )

        # Mark which tasks were actually placed onto SQS.
        # Remaining tasks stay in DynamoDB with sqsEnqueued=false until the worker refills.
        await task_service.mark_tasks_enqueued(job_id, successful_task_ids)
        
        logger.info(f"[{request_id}] Queued tasks: {successful_count} successful, {failed_count} failed")
        
        # Update job status based on queuing results
        if successful_count > 0:
            await job_service.update_job_status(job_id, 'processing')
        else:
            await job_service.update_job_status(job_id, 'failed')
            raise QueueError("Failed to queue any tasks")
        
        # 8. Build and return response
        estimated_minutes = job_service.calculate_estimated_completion(enrichment_request)
        websocket_url = get_config('WEBSOCKET_API_URL')
        
        response = JobResponse(
            jobId=job_id,
            totalTasks=len(task_ids),  # Use actual task count (some rows may be skipped)
            status="processing",
            estimatedCompletionMinutes=estimated_minutes,
            websocketUrl=websocket_url,
            createdAt=datetime.utcnow().isoformat()  # Convert to ISO string
        )
        
        logger.info(f"[{request_id}] Job created successfully: {response.jobId}")
        
        return {
            'statusCode': HTTP_STATUS['OK'],
            'headers': {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Headers': 'Content-Type,Authorization',
                'Access-Control-Allow-Methods': 'POST,OPTIONS'
            },
            'body': response.json()
        }
        
    except AuthenticationError as e:
        logger.error(f"[{request_id}] Authentication failed: {str(e)}")
        return create_error_response(
            HTTP_STATUS['UNAUTHORIZED'],
            str(e),
            ERROR_CODES['INVALID_SESSION'],
            request_id
        )
        
    except AuthorizationError as e:
        logger.error(f"[{request_id}] Authorization failed: {str(e)}")
        return create_error_response(
            HTTP_STATUS['FORBIDDEN'],
            str(e),
            ERROR_CODES['INSUFFICIENT_PERMISSIONS'],
            request_id
        )
        
    except DatabaseError as e:
        logger.error(f"[{request_id}] Database error: {str(e)}")
        return create_error_response(
            HTTP_STATUS['SERVICE_UNAVAILABLE'],
            "Database temporarily unavailable",
            ERROR_CODES['DATABASE_ERROR'],
            request_id
        )
        
    except QueueError as e:
        logger.error(f"[{request_id}] Queue error: {str(e)}")
        return create_error_response(
            HTTP_STATUS['SERVICE_UNAVAILABLE'],
            "Task queuing failed",
            ERROR_CODES['QUEUE_ERROR'],
            request_id
        )
        
    except Exception as e:
        logger.error(f"[{request_id}] Unexpected error: {str(e)}", exc_info=True)
        return create_error_response(
            HTTP_STATUS['INTERNAL_ERROR'],
            "Internal server error",
            ERROR_CODES['INTERNAL_ERROR'],
            request_id
        )


def create_error_response(status_code: int, message: str, error_code: str, request_id: str) -> Dict[str, Any]:
    """Create standardized error response"""
    error_response = ErrorResponse(
        error=message,
        errorCode=error_code,
        requestId=request_id
    )
    
    return {
        'statusCode': status_code,
        'headers': {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
        },
        'body': error_response.json()
    }


def create_validation_error_response(validation_error: PydanticValidationError, request_id: str) -> Dict[str, Any]:
    """Create validation error response with field details"""
    validation_errors = []
    for error in validation_error.errors():
        validation_errors.append({
            'field': '.'.join(str(loc) for loc in error['loc']),
            'message': error['msg'],
            'type': error['type']
        })
    
    error_response = ValidationErrorResponse(
        error="Request validation failed",
        errorCode=ERROR_CODES['VALIDATION_ERROR'],
        validationErrors=validation_errors,
        requestId=request_id
    )
    
    return {
        'statusCode': HTTP_STATUS['BAD_REQUEST'],
        'headers': {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
        },
        'body': error_response.json()
    }


