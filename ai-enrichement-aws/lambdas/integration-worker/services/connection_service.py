"""
Connection Service for fetching and decrypting integration connections
"""

import logging
from typing import Optional, Dict, Any

import asyncpg

from utils.secrets import get_database_credentials
from utils.encryption import decrypt

logger = logging.getLogger(__name__)

_connection_cache: Dict[str, Dict[str, Any]] = {}


class IntegrationConnectionService:
    """
    Service for managing integration connections
    """
    
    def __init__(self):
        pass
    
    async def get_connection(
        self,
        connection_id: str,
        user_id: str
    ) -> Optional[Dict[str, Any]]:
        """
        Fetch integration connection data from database
        Validates that connection belongs to the user
        
        Args:
            connection_id: Connection ID
            user_id: User ID to validate ownership
            
        Returns:
            Connection data dict or None if not found/unauthorized
        """
        cache_key = f"{connection_id}:{user_id}"
        if cache_key in _connection_cache:
            return _connection_cache[cache_key]
        
        db_creds = await get_database_credentials()
        if not db_creds or not isinstance(db_creds, dict):
            logger.error("get_database_credentials returned None or non-dict")
            return None
        
        neon_url = db_creds.get('NEON_LISTS_DATABASE_URL') or db_creds.get('NEON_DATABASE_URL')
        if not neon_url:
            logger.warning("NEON_LISTS_DATABASE_URL / NEON_DATABASE_URL not configured")
            return None
        
        if neon_url.startswith('postgresql+asyncpg://'):
            neon_url = neon_url.replace('postgresql+asyncpg://', 'postgresql://', 1)
        
        conn = None
        try:
            conn = await asyncpg.connect(neon_url)
            row = await conn.fetchrow(
                """
                SELECT 
                    id, user_id, provider_key, name,
                    encrypted_secret, iv, tag
                FROM integration_connections 
                WHERE id = $1 AND user_id = $2 
                LIMIT 1
                """,
                connection_id,
                user_id
            )
            
            if not row:
                logger.warning(f"Integration connection {connection_id} not found or unauthorized for user {user_id}")
                _connection_cache[cache_key] = None
                return None
            
            connection_data = {
                'id': row['id'],
                'userId': row['user_id'],
                'providerKey': row['provider_key'],
                'name': row['name'],
                'encryptedSecret': row['encrypted_secret'],
                'iv': row['iv'],
                'tag': row['tag'],
            }
            
            _connection_cache[cache_key] = connection_data
            return connection_data
            
        except Exception as e:
            logger.error(f"Failed to fetch integration connection {connection_id}: {e}")
            return None
        finally:
            if conn is not None:
                try:
                    await conn.close()
                except Exception:
                    pass
    
    async def decrypt_secret(self, connection_data: Dict[str, Any]) -> Optional[str]:
        """
        Decrypt the connection secret (API key)
        
        Args:
            connection_data: Connection data with encrypted_secret, iv, tag
            
        Returns:
            Decrypted secret or None if decryption fails
        """
        if not connection_data or not isinstance(connection_data, dict):
            logger.error("decrypt_secret called with None or non-dict connection_data")
            return None
        
        encrypted_secret = connection_data.get('encryptedSecret')
        iv = connection_data.get('iv')
        tag = connection_data.get('tag')
        
        if not encrypted_secret or not iv or not tag:
            return None
        
        try:
            decrypted = await decrypt(
                encrypted_data=encrypted_secret,
                iv=iv,
                tag=tag
            )
            return decrypted
        except Exception as e:
            logger.error(f"Failed to decrypt integration connection secret: {e}")
            return None
