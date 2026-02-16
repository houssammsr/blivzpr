"""
Constants and configuration for Orchestrator Lambda
"""

import os
from typing import Dict

# Environment variable names
ENV_VARS = {
    'AWS_REGION': 'AWS_REGION',
    'DYNAMODB_JOBS_TABLE': 'DYNAMODB_JOBS_TABLE', 
    'DYNAMODB_TASKS_TABLE': 'DYNAMODB_TASKS_TABLE',
    'DYNAMODB_CONNECTIONS_TABLE': 'DYNAMODB_CONNECTIONS_TABLE',
    'SQS_QUEUE_URL': 'SQS_QUEUE_URL',
    'HTTP_API_SQS_QUEUE_URL': 'HTTP_API_SQS_QUEUE_URL',
    'INTEGRATION_SQS_QUEUE_URL': 'INTEGRATION_SQS_QUEUE_URL',
    'SECRETS_API_KEYS': 'SECRETS_API_KEYS',
    'SECRETS_DATABASE': 'SECRETS_DATABASE',
    'WEBSOCKET_API_URL': 'WEBSOCKET_API_URL',
    'JOB_DISPATCH_WINDOW_SIZE': 'JOB_DISPATCH_WINDOW_SIZE',
    'HTTP_API_JOB_DISPATCH_WINDOW_SIZE': 'HTTP_API_JOB_DISPATCH_WINDOW_SIZE',
    'LOG_LEVEL': 'LOG_LEVEL'
}

# Default values
DEFAULTS = {
    'AWS_REGION': 'us-east-1',
    'DYNAMODB_JOBS_TABLE': 'enrichment_jobs',
    'DYNAMODB_TASKS_TABLE': 'enrichment_tasks', 
    'DYNAMODB_CONNECTIONS_TABLE': 'websocket_connections',
    'SECRETS_API_KEYS': 'enrichment/api-keys',
    'SECRETS_DATABASE': 'enrichment/database',
    'JOB_DISPATCH_WINDOW_SIZE': '25',
    'HTTP_API_JOB_DISPATCH_WINDOW_SIZE': '50',
    'INTEGRATION_JOB_DISPATCH_WINDOW_SIZE': '50',
    'LOG_LEVEL': 'INFO'
}

# Get configuration values
def get_config(key: str, default: str = None) -> str:
    """Get configuration value from environment or defaults"""
    env_key = ENV_VARS.get(key)
    if not env_key:
        raise ValueError(f"Unknown config key: {key}")

    value = os.getenv(env_key, default if default is not None else DEFAULTS.get(key))
    if not value:
        raise ValueError(f"Required configuration missing: {key}")
    
    return value

# Task type configurations
TASK_TYPE_CONFIG = {
    'raven': {
        'estimated_seconds': 20,
        'memory_mb': 1024,
        'timeout_seconds': 300,
        'priority_weight': 3
    },
    'scrape_answer': {
        'estimated_seconds': 15,
        'memory_mb': 1024,
        'timeout_seconds': 300,
        'priority_weight': 3
    },
    'falcon': {
        'estimated_seconds': 15,
        'memory_mb': 1024,
        'timeout_seconds': 300,
        'priority_weight': 3
    },
    'falcon_v2': {
        'estimated_seconds': 8,
        'memory_mb': 512,
        'timeout_seconds': 180,
        'priority_weight': 2
    },
    'aitext': {
        'estimated_seconds': 8,
        'memory_mb': 512, 
        'timeout_seconds': 180,
        'priority_weight': 2
    },
    'enrichment': {
        'estimated_seconds': 5,
        'memory_mb': 256,
        'timeout_seconds': 120,
        'priority_weight': 1
    },
    'integration': {
        'estimated_seconds': 5,
        'memory_mb': 512,
        'timeout_seconds': 120,
        'priority_weight': 2
    },
    'http_api': {
        'estimated_seconds': 5,
        'memory_mb': 512,
        'timeout_seconds': 120,
        'priority_weight': 2
    }
}

# Limits and constraints
LIMITS = {
    'MAX_ROWS_PER_JOB': 3000,
    'MIN_ROWS_PER_JOB': 1,
    'MAX_PROMPT_LENGTH': 5000,
    'MAX_COLUMN_KEY_LENGTH': 100,
    'DEFAULT_BATCH_SIZE': 5,
    'MAX_BATCH_SIZE': 10,
    'DYNAMODB_BATCH_SIZE': 25,  # DynamoDB BatchWriteItem limit
    'SQS_BATCH_SIZE': 10,       # SQS SendMessageBatch limit
    'JOB_TTL_DAYS': 30,         # How long to keep jobs
    'ESTIMATED_CONCURRENCY': 200  # Estimated worker concurrency for time calculation
}

# HTTP status codes
HTTP_STATUS = {
    'OK': 200,
    'BAD_REQUEST': 400,
    'UNAUTHORIZED': 401,
    'FORBIDDEN': 403,
    'NOT_FOUND': 404,
    'TOO_MANY_REQUESTS': 429,
    'INTERNAL_ERROR': 500,
    'SERVICE_UNAVAILABLE': 503
}

# Error codes for client handling
ERROR_CODES = {
    'INVALID_SESSION': 'INVALID_SESSION',
    'SESSION_EXPIRED': 'SESSION_EXPIRED',
    'INSUFFICIENT_PERMISSIONS': 'INSUFFICIENT_PERMISSIONS',
    'VALIDATION_ERROR': 'VALIDATION_ERROR',
    'LIST_NOT_FOUND': 'LIST_NOT_FOUND',
    'RATE_LIMIT_EXCEEDED': 'RATE_LIMIT_EXCEEDED',
    'DATABASE_ERROR': 'DATABASE_ERROR',
    'QUEUE_ERROR': 'QUEUE_ERROR',
    'INTERNAL_ERROR': 'INTERNAL_ERROR'
}
