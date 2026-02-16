"""
Encryption utility for decrypting user API keys
Matches the TypeScript AES-256-GCM implementation in src/lib/encryption.ts
"""

import logging
import base64
import json
import boto3
from typing import Optional
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.backends import default_backend
from botocore.exceptions import ClientError

from .constants import get_config

logger = logging.getLogger(__name__)

# Cache encryption key for Lambda container reuse
_encryption_key_cache: Optional[bytes] = None


async def get_encryption_key() -> bytes:
    """
    Get encryption key from AWS Secrets Manager
    Caches the key for Lambda container reuse
    
    Returns:
        32-byte encryption key for AES-256
        
    Raises:
        Exception: If key cannot be retrieved or is invalid
    """
    
    global _encryption_key_cache
    
    if _encryption_key_cache is not None:
        logger.debug("Using cached encryption key")
        return _encryption_key_cache
    
    try:
        secrets_client = boto3.client(
            'secretsmanager',
            region_name=get_config('AWS_REGION', 'us-east-1')
        )
        
        secret_name = 'enrichment/encryption-key'
        
        logger.info(f"Retrieving encryption key from Secrets Manager: {secret_name}")
        
        response = secrets_client.get_secret_value(SecretId=secret_name)
        secret_data = json.loads(response['SecretString'])
        
        hex_key = secret_data.get('ENCRYPTION_KEY')
        if not hex_key:
            raise Exception("ENCRYPTION_KEY not found in secret")
        
        # Convert hex string to bytes (matches TypeScript Buffer.from(HEX_ENCRYPTION_KEY, 'hex'))
        key_bytes = bytes.fromhex(hex_key)
        
        # Validate key length (must be 32 bytes for AES-256)
        if len(key_bytes) != 32:
            raise Exception(f"ENCRYPTION_KEY must be 32 bytes (64 hex chars). Got {len(key_bytes)} bytes")
        
        # Cache for container reuse
        _encryption_key_cache = key_bytes
        
        logger.info("Encryption key retrieved and validated successfully")
        return key_bytes
        
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"Failed to retrieve encryption key from Secrets Manager: {error_code}")
        raise Exception(f"Encryption key unavailable: {error_code}")
    except json.JSONDecodeError as e:
        logger.error(f"Invalid JSON in encryption key secret: {e}")
        raise Exception("Invalid encryption key format")
    except ValueError as e:
        logger.error(f"Invalid hex string in ENCRYPTION_KEY: {e}")
        raise Exception("ENCRYPTION_KEY must be valid hex string")
    except Exception as e:
        logger.error(f"Unexpected error retrieving encryption key: {e}")
        raise


async def decrypt(encrypted_data: str, iv: str, tag: str) -> str:
    """
    Decrypt data using AES-256-GCM
    Matches the TypeScript implementation in src/lib/encryption.ts
    
    Args:
        encrypted_data: Base64 encoded encrypted data
        iv: Base64 encoded initialization vector (12 bytes, standard AES-GCM nonce size)
        tag: Base64 encoded authentication tag (16 bytes)
        
    Returns:
        Decrypted plaintext string
        
    Raises:
        Exception: If decryption fails (wrong key, corrupted data, etc.)
    """
    
    try:
        # Get encryption key
        key = await get_encryption_key()
        
        # Decode base64 inputs
        encrypted_bytes = base64.b64decode(encrypted_data)
        iv_bytes = base64.b64decode(iv)
        tag_bytes = base64.b64decode(tag)
        
        # Validate IV length (12 bytes is standard for AES-GCM, matches TypeScript implementation)
        if len(iv_bytes) != 12:
            raise Exception(f"Invalid IV length: {len(iv_bytes)} bytes (expected 12)")
        
        # Validate tag length (should be 16 bytes for GCM)
        if len(tag_bytes) != 16:
            raise Exception(f"Invalid tag length: {len(tag_bytes)} bytes (expected 16)")
        
        # Create AESGCM cipher
        aesgcm = AESGCM(key)
        
        # Combine encrypted data and tag (AESGCM expects them together)
        ciphertext_with_tag = encrypted_bytes + tag_bytes
        
        # Decrypt and verify
        decrypted_bytes = aesgcm.decrypt(iv_bytes, ciphertext_with_tag, None)
        
        # Convert to string
        decrypted_text = decrypted_bytes.decode('utf-8')
        
        logger.debug("Decryption successful")
        return decrypted_text
        
    except Exception as e:
        logger.error(f"Decryption failed: {e}")
        raise Exception(f"Failed to decrypt API key: {str(e)}")


def clear_encryption_cache():
    """
    Clear cached encryption key (useful for testing or forcing refresh)
    """
    
    global _encryption_key_cache
    _encryption_key_cache = None
    logger.info("Encryption key cache cleared")

