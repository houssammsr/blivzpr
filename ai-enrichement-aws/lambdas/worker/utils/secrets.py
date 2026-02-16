"""
AWS Secrets Manager utility for retrieving API keys and database credentials
Implements caching for Lambda container reuse
"""

import json
import logging
import boto3
from typing import Dict, Any
from botocore.exceptions import ClientError

from .constants import get_config, SECRETS_API_KEYS, SECRETS_DATABASE

logger = logging.getLogger(__name__)

# Cache secrets for Lambda container reuse
_api_keys_cache = None
_database_creds_cache = None


async def get_api_keys() -> Dict[str, str]:
    """
    Get API keys from AWS Secrets Manager
    Caches result for Lambda container reuse
    
    Returns:
        Dictionary with API keys (EXA_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, etc.)
    """
    
    global _api_keys_cache
    
    if _api_keys_cache is not None:
        logger.debug("Using cached API keys")
        return _api_keys_cache
    
    try:
        secrets_client = boto3.client('secretsmanager', region_name=get_config('AWS_REGION'))
        
        logger.info(f"Retrieving API keys from Secrets Manager: {SECRETS_API_KEYS}")
        
        response = secrets_client.get_secret_value(SecretId=SECRETS_API_KEYS)
        secret_data = json.loads(response['SecretString'])
        
        # Cache for container reuse
        _api_keys_cache = secret_data
        
        logger.info(f"Successfully retrieved API keys: {list(secret_data.keys())}")
        return secret_data
        
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"Failed to retrieve API keys: {error_code}")
        raise Exception(f"API keys retrieval failed: {error_code}")
    except json.JSONDecodeError as e:
        logger.error(f"Invalid JSON in API keys secret: {e}")
        raise Exception("Invalid API keys format")
    except Exception as e:
        logger.error(f"Unexpected error retrieving API keys: {e}")
        raise Exception(f"API keys unavailable: {str(e)}")


async def get_database_credentials() -> Dict[str, str]:
    """
    Get database credentials from AWS Secrets Manager
    Caches result for Lambda container reuse
    
    Returns:
        Dictionary with database credentials (NEON_DATABASE_URL)
    """
    
    global _database_creds_cache
    
    if _database_creds_cache is not None:
        logger.debug("Using cached database credentials")
        return _database_creds_cache
    
    try:
        secrets_client = boto3.client('secretsmanager', region_name=get_config('AWS_REGION'))
        
        logger.info(f"Retrieving database credentials from Secrets Manager: {SECRETS_DATABASE}")
        
        response = secrets_client.get_secret_value(SecretId=SECRETS_DATABASE)
        secret_data = json.loads(response['SecretString'])
        
        # Cache for container reuse
        _database_creds_cache = secret_data
        
        logger.info("Successfully retrieved database credentials")
        return secret_data
        
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"Failed to retrieve database credentials: {error_code}")
        raise Exception(f"Database credentials retrieval failed: {error_code}")
    except json.JSONDecodeError as e:
        logger.error(f"Invalid JSON in database credentials secret: {e}")
        raise Exception("Invalid database credentials format")
    except Exception as e:
        logger.error(f"Unexpected error retrieving database credentials: {e}")
        raise Exception(f"Database credentials unavailable: {str(e)}")


def clear_secrets_cache():
    """
    Clear secrets cache (useful for testing or forcing refresh)
    """
    
    global _api_keys_cache, _database_creds_cache
    
    _api_keys_cache = None
    _database_creds_cache = None
    
    logger.info("Secrets cache cleared")

