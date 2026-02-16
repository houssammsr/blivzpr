"""
Constants and configuration for Worker Lambda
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

# Task execution limits
MAX_RETRIES = 3
TASK_TIMEOUT_SECONDS = 300  # 5 minutes per task

# Enrichment task types
TASK_TYPES = {
    'raven': 'Raven research with web search',
    'aitext': 'AI text generation without search',
    'enrichment': 'Standard enrichment (legacy)'
}

