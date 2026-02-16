"""Constants and configuration for HTTP API Worker Lambda
"""

import os


def get_config(key: str, default: str = None) -> str:
    """Get configuration value from environment variables"""
    return os.environ.get(key, default)


# DynamoDB table names
DYNAMODB_JOBS_TABLE = get_config('DYNAMODB_JOBS_TABLE', 'enrichment_jobs')
DYNAMODB_TASKS_TABLE = get_config('DYNAMODB_TASKS_TABLE', 'enrichment_tasks')
DYNAMODB_CONNECTIONS_TABLE = get_config('DYNAMODB_CONNECTIONS_TABLE', 'websocket_connections')

# AWS Region
AWS_REGION = get_config('AWS_REGION', 'us-east-1')

# Secrets Manager
SECRETS_API_KEYS = get_config('SECRETS_API_KEYS', 'enrichment/api-keys')
SECRETS_DATABASE = get_config('SECRETS_DATABASE', 'enrichment/database')

# WebSocket API
WEBSOCKET_API_URL = get_config('WEBSOCKET_API_URL')

# HTTP API SQS Queue
HTTP_API_SQS_QUEUE_URL = get_config('HTTP_API_SQS_QUEUE_URL')

# HTTP API Configuration
HTTP_API_TIMEOUT_SECONDS = int(get_config('HTTP_API_TIMEOUT_SECONDS', '30'))
HTTP_API_MAX_RESPONSE_SIZE = int(get_config('HTTP_API_MAX_RESPONSE_SIZE', '10485760'))  # 10MB
HTTP_API_MAX_REDIRECTS = int(get_config('HTTP_API_MAX_REDIRECTS', '5'))
HTTP_API_JOB_DISPATCH_WINDOW_SIZE = int(get_config('HTTP_API_JOB_DISPATCH_WINDOW_SIZE', '50'))

# Task execution limits
MAX_RETRIES = 3
TASK_TIMEOUT_SECONDS = 120  # 2 minutes per task
