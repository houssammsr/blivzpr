"""
Job service for creating and managing enrichment jobs in DynamoDB
Handles job creation, status tracking, and metadata management
"""

import logging
import uuid
from datetime import datetime, timedelta
from typing import Dict, Any, Optional
import boto3
from botocore.exceptions import ClientError

from models.request_models import EnrichmentRequest
from models.user import AuthenticatedUser
from utils.constants import get_config, TASK_TYPE_CONFIG, LIMITS
from utils.errors import DatabaseError

logger = logging.getLogger(__name__)


class JobService:
    """
    Service for managing enrichment jobs in DynamoDB
    """
    
    def __init__(self):
        self.dynamodb = boto3.resource(
            'dynamodb',
            region_name=get_config('AWS_REGION')
        )
        self.jobs_table = self.dynamodb.Table(get_config('DYNAMODB_JOBS_TABLE'))
    
    async def create_job(
        self, 
        user: AuthenticatedUser, 
        request: EnrichmentRequest,
        request_id: str
    ) -> str:
        """
        Create a new enrichment job in DynamoDB
        
        Args:
            user: Authenticated user creating the job
            request: Validated enrichment request
            request_id: Lambda request ID for tracking
            
        Returns:
            Created job ID
            
        Raises:
            DatabaseError: If job creation fails
        """
        
        job_id = f"job_{uuid.uuid4().hex}"
        current_time = datetime.utcnow()
        ttl_expiration = current_time + timedelta(days=LIMITS['JOB_TTL_DAYS'])
        
        # Calculate job metadata
        total_tasks = len(request.rows)
        task_config = TASK_TYPE_CONFIG.get(request.taskType, TASK_TYPE_CONFIG['enrichment'])
        
        job_item = {
            'jobId': job_id,
            'userId': user.id,
            'listId': request.listId,
            'status': 'pending',
            'jobType': request.taskType,
            'totalTasks': total_tasks,
            'completedTasks': 0,
            'failedTasks': 0,
            'createdAt': current_time.isoformat(),
            'updatedAt': current_time.isoformat(),
            'ttlExpiration': int(ttl_expiration.timestamp()),
            'metadata': {
                'prompt': request.prompt,
                'columnKey': request.columnKey,
                'batchSize': request.batchSize or LIMITS['DEFAULT_BATCH_SIZE'],
                'priority': request.priority or 'medium',
                'webhookUrl': request.webhookUrl,
                'requestId': request_id,
                'estimatedSeconds': task_config['estimated_seconds'],
                'userEmail': user.email,
                'userSessionId': user.session_id
            }
        }
        
        try:
            logger.info(f"Creating job {job_id} for user {user.email} with {total_tasks} tasks")
            
            # Create job record in DynamoDB
            self.jobs_table.put_item(Item=job_item)
            
            logger.info(f"Successfully created job {job_id}")
            return job_id
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error creating job: {error_code}")
            raise DatabaseError(f"Failed to create job: {error_code}")
        except Exception as e:
            logger.error(f"Unexpected error creating job: {e}")
            raise DatabaseError(f"Job creation failed: {str(e)}")
    
    async def get_job(self, job_id: str, user_id: str = None) -> Optional[Dict[str, Any]]:
        """
        Retrieve job details from DynamoDB
        
        Args:
            job_id: Job identifier
            user_id: Optional user ID for access control
            
        Returns:
            Job data or None if not found
        """
        
        try:
            response = self.jobs_table.get_item(Key={'jobId': job_id})
            
            if 'Item' not in response:
                return None
            
            job_data = response['Item']
            
            # Check user access if user_id provided
            if user_id and job_data.get('userId') != user_id:
                logger.warning(f"User {user_id} attempted to access job {job_id} owned by {job_data.get('userId')}")
                return None
            
            return job_data
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error retrieving job {job_id}: {error_code}")
            raise DatabaseError(f"Failed to retrieve job: {error_code}")
    
    async def update_job_status(self, job_id: str, status: str, **kwargs) -> bool:
        """
        Update job status and related fields
        
        Args:
            job_id: Job identifier
            status: New status (pending, processing, completed, failed)
            **kwargs: Additional fields to update
            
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
            
            # Add optional fields
            if 'completed_tasks' in kwargs:
                update_expression += ", completedTasks = :completed_tasks"
                expression_attribute_values[':completed_tasks'] = kwargs['completed_tasks']
            
            if 'failed_tasks' in kwargs:
                update_expression += ", failedTasks = :failed_tasks"
                expression_attribute_values[':failed_tasks'] = kwargs['failed_tasks']
            
            if status == 'completed':
                update_expression += ", completedAt = :completed_at"
                expression_attribute_values[':completed_at'] = datetime.utcnow().isoformat()
            
            self.jobs_table.update_item(
                Key={'jobId': job_id},
                UpdateExpression=update_expression,
                ExpressionAttributeNames=expression_attribute_names,
                ExpressionAttributeValues=expression_attribute_values
            )
            
            logger.info(f"Updated job {job_id} status to {status}")
            return True
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error updating job {job_id}: {error_code}")
            raise DatabaseError(f"Failed to update job: {error_code}")
    
    async def increment_task_counters(self, job_id: str, completed: int = 0, failed: int = 0) -> bool:
        """
        Atomically increment task completion counters
        
        Args:
            job_id: Job identifier
            completed: Number to add to completedTasks
            failed: Number to add to failedTasks
            
        Returns:
            True if update successful
        """
        
        try:
            update_expression = "SET updatedAt = :updated_at"
            expression_attribute_values = {':updated_at': datetime.utcnow().isoformat()}
            
            if completed > 0:
                update_expression += " ADD completedTasks :completed"
                expression_attribute_values[':completed'] = completed
            
            if failed > 0:
                update_expression += " ADD failedTasks :failed"
                expression_attribute_values[':failed'] = failed
            
            self.jobs_table.update_item(
                Key={'jobId': job_id},
                UpdateExpression=update_expression,
                ExpressionAttributeValues=expression_attribute_values
            )
            
            logger.info(f"Incremented job {job_id} counters - completed: +{completed}, failed: +{failed}")
            return True
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error incrementing counters for job {job_id}: {error_code}")
            return False
    
    async def get_user_jobs(
        self,
        user_id: str,
        status: str = None,
        limit: int = 50
    ) -> list:
        """
        Get all jobs for a user, optionally filtered by status (uses GSI)
        
        Args:
            user_id: User identifier
            status: Optional status filter (pending, processing, completed, failed)
            limit: Maximum number of jobs to return
            
        Returns:
            List of job records sorted by creation time
        """
        
        try:
            if status:
                # Use userId-status-index GSI
                response = self.jobs_table.query(
                    IndexName='userId-status-index',
                    KeyConditionExpression='userId = :user_id AND #status = :status',
                    ExpressionAttributeNames={'#status': 'status'},
                    ExpressionAttributeValues={
                        ':user_id': user_id,
                        ':status': status
                    },
                    ScanIndexForward=False,  # Newest first
                    Limit=limit
                )
            else:
                # Use userId-createdAt-index GSI for chronological listing
                response = self.jobs_table.query(
                    IndexName='userId-createdAt-index',
                    KeyConditionExpression='userId = :user_id',
                    ExpressionAttributeValues={':user_id': user_id},
                    ScanIndexForward=False,  # Newest first
                    Limit=limit
                )
            
            jobs = response.get('Items', [])
            logger.info(f"Found {len(jobs)} jobs for user {user_id}" + (f" with status {status}" if status else ""))
            
            return jobs
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error querying user jobs: {error_code}")
            raise DatabaseError(f"Failed to query user jobs: {error_code}")
    
    async def get_active_jobs(self, user_id: str, limit: int = 20) -> list:
        """
        Get user's active (pending + processing) jobs using GSI
        
        Args:
            user_id: User identifier
            limit: Maximum number of jobs per status
            
        Returns:
            List of active job records
        """
        
        try:
            active_jobs = []
            
            # Get pending jobs
            pending_jobs = await self.get_user_jobs(user_id, status='pending', limit=limit)
            active_jobs.extend(pending_jobs)
            
            # Get processing jobs
            processing_jobs = await self.get_user_jobs(user_id, status='processing', limit=limit)
            active_jobs.extend(processing_jobs)
            
            logger.info(f"Found {len(active_jobs)} active jobs for user {user_id}")
            return active_jobs
            
        except Exception as e:
            logger.error(f"Error getting active jobs for user {user_id}: {e}")
            return []
    
    async def get_job_history(
        self,
        user_id: str,
        limit: int = 100,
        last_evaluated_key: Dict = None
    ) -> Dict[str, Any]:
        """
        Get paginated job history for a user using GSI
        
        Args:
            user_id: User identifier
            limit: Number of jobs per page
            last_evaluated_key: Pagination token from previous request
            
        Returns:
            Dictionary with 'jobs' list and optional 'lastEvaluatedKey' for pagination
        """
        
        try:
            query_params = {
                'IndexName': 'userId-createdAt-index',
                'KeyConditionExpression': 'userId = :user_id',
                'ExpressionAttributeValues': {':user_id': user_id},
                'ScanIndexForward': False,  # Newest first
                'Limit': limit
            }
            
            if last_evaluated_key:
                query_params['ExclusiveStartKey'] = last_evaluated_key
            
            response = self.jobs_table.query(**query_params)
            
            result = {
                'jobs': response.get('Items', []),
                'count': len(response.get('Items', []))
            }
            
            # Add pagination token if more results available
            if 'LastEvaluatedKey' in response:
                result['lastEvaluatedKey'] = response['LastEvaluatedKey']
            
            logger.info(f"Retrieved {result['count']} jobs for user {user_id} (page)")
            return result
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"DynamoDB error querying job history: {error_code}")
            raise DatabaseError(f"Failed to query job history: {error_code}")
    
    async def get_job_stats_by_user(self, user_id: str) -> Dict[str, int]:
        """
        Get job statistics for a user across all statuses using GSI
        
        Args:
            user_id: User identifier
            
        Returns:
            Dictionary with counts by status
        """
        
        try:
            stats = {
                'total': 0,
                'pending': 0,
                'processing': 0,
                'completed': 0,
                'failed': 0
            }
            
            # Query all user jobs
            all_jobs = await self.get_user_jobs(user_id, limit=1000)
            
            for job in all_jobs:
                job_status = job.get('status', 'unknown')
                stats['total'] += 1
                if job_status in stats:
                    stats[job_status] += 1
            
            logger.info(f"Job stats for user {user_id}: {stats}")
            return stats
            
        except Exception as e:
            logger.error(f"Error getting job stats for user {user_id}: {e}")
            return {'total': 0, 'pending': 0, 'processing': 0, 'completed': 0, 'failed': 0}
    
    def calculate_estimated_completion(self, request: EnrichmentRequest) -> int:
        """
        Calculate estimated completion time in minutes
        
        Args:
            request: Enrichment request
            
        Returns:
            Estimated completion time in minutes
        """
        
        task_config = TASK_TYPE_CONFIG.get(request.taskType, TASK_TYPE_CONFIG['enrichment'])
        avg_task_seconds = task_config['estimated_seconds']
        total_tasks = len(request.rows)
        estimated_concurrency = LIMITS['ESTIMATED_CONCURRENCY']
        
        # Calculate parallel processing time
        total_seconds = (total_tasks * avg_task_seconds) / estimated_concurrency
        estimated_minutes = max(1, int(total_seconds / 60))  # At least 1 minute
        
        logger.info(f"Estimated completion: {total_tasks} tasks * {avg_task_seconds}s / {estimated_concurrency} workers = {estimated_minutes} minutes")
        
        return estimated_minutes
