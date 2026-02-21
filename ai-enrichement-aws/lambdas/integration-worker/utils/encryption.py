"""
AES-256-GCM decryption utilities for integration connection secrets
Matches the encryption format from Next.js encryption.ts
"""

import logging
import base64
import json
import boto3
from typing import Optional

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from botocore.exceptions import ClientError

from .constants import get_config

logger = logging.getLogger(__name__)

_encryption_key_cache: Optional[bytes] = None


async def get_encryption_key() -> bytes:
    global _encryption_key_cache

    if _encryption_key_cache is not None:
        return _encryption_key_cache

    secrets_client = boto3.client(
        'secretsmanager',
        region_name=get_config('AWS_REGION', 'us-east-1')
    )

    secret_name = 'enrichment/encryption-key'

    try:
        response = secrets_client.get_secret_value(SecretId=secret_name)
        secret_data = json.loads(response['SecretString'])

        hex_key = secret_data.get('ENCRYPTION_KEY')
        if not hex_key:
            raise Exception('ENCRYPTION_KEY not found in secret')

        key_bytes = bytes.fromhex(hex_key)
        if len(key_bytes) != 32:
            raise Exception(f"ENCRYPTION_KEY must be 32 bytes. Got {len(key_bytes)} bytes")

        _encryption_key_cache = key_bytes
        return key_bytes

    except ClientError as e:
        error_code = e.response['Error']['Code']
        raise Exception(f"Encryption key unavailable: {error_code}")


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
    """
    try:
        key = await get_encryption_key()

        encrypted_bytes = base64.b64decode(encrypted_data)
        iv_bytes = base64.b64decode(iv)
        tag_bytes = base64.b64decode(tag)
        
        # Validate IV length (12 bytes is standard for AES-GCM, matches TypeScript implementation)
        if len(iv_bytes) != 12:
            raise Exception(f"Invalid IV length: {len(iv_bytes)} bytes (expected 12)")
        
        # Validate tag length (should be 16 bytes for GCM)
        if len(tag_bytes) != 16:
            raise Exception(f"Invalid tag length: {len(tag_bytes)} bytes (expected 16)")

        aesgcm = AESGCM(key)
        decrypted_bytes = aesgcm.decrypt(iv_bytes, encrypted_bytes + tag_bytes, None)
        
        logger.debug("Decryption successful")
        return decrypted_bytes.decode('utf-8')
    except Exception as e:
        logger.error(f"Decryption failed: {e}")
        raise Exception(f"Failed to decrypt: {str(e)}")


async def encrypt_token(plaintext: str) -> dict:
    """
    Encrypt data using AES-256-GCM
    Matches the TypeScript implementation in src/lib/encryption.ts
    
    Args:
        plaintext: String to encrypt
        
    Returns:
        Dict with encryptedData, iv, tag (all base64 encoded)
    """
    import os
    
    try:
        key = await get_encryption_key()
        
        # Generate random 12-byte IV (standard for AES-GCM)
        iv_bytes = os.urandom(12)
        
        aesgcm = AESGCM(key)
        plaintext_bytes = plaintext.encode('utf-8')
        
        # Encrypt (returns ciphertext + tag concatenated)
        encrypted_with_tag = aesgcm.encrypt(iv_bytes, plaintext_bytes, None)
        
        # Split: last 16 bytes is the auth tag
        encrypted_bytes = encrypted_with_tag[:-16]
        tag_bytes = encrypted_with_tag[-16:]
        
        result = {
            'encryptedData': base64.b64encode(encrypted_bytes).decode('utf-8'),
            'iv': base64.b64encode(iv_bytes).decode('utf-8'),
            'tag': base64.b64encode(tag_bytes).decode('utf-8'),
        }
        
        logger.debug("Encryption successful")
        return result
    except Exception as e:
        logger.error(f"Encryption failed: {e}")
        raise Exception(f"Failed to encrypt: {str(e)}")
