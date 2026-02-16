"""
Connection Service for fetching and decrypting HTTP API connections
"""

import logging
import json
from typing import Optional, Dict, Any, List

import asyncpg

from utils.secrets import get_database_credentials
from utils.encryption import decrypt

logger = logging.getLogger(__name__)

_connection_cache: Dict[str, Dict[str, Any]] = {}


class ConnectionService:
    """
    Service for managing HTTP API connections
    """
    
    def __init__(self):
        pass

    def _normalize_allowed_hosts(self, raw_allowed_hosts: Any) -> List[str]:
        if raw_allowed_hosts is None:
            return []

        if isinstance(raw_allowed_hosts, list):
            return [str(h).strip() for h in raw_allowed_hosts if str(h).strip()]

        if isinstance(raw_allowed_hosts, str):
            s = raw_allowed_hosts.strip()
            if not s:
                return []
            try:
                parsed = json.loads(s)
                if isinstance(parsed, list):
                    return [str(h).strip() for h in parsed if str(h).strip()]
            except Exception:
                pass

            parts = [p.strip() for p in s.split(',')]
            return [p for p in parts if p]

        return [str(raw_allowed_hosts).strip()] if str(raw_allowed_hosts).strip() else []
    
    async def get_connection(
        self,
        connection_id: str,
        user_id: str
    ) -> Optional[Dict[str, Any]]:
        """
        Fetch connection data from database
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
                    id, user_id, name, allowed_hosts, auth_type,
                    auth_header_name, auth_query_param_name,
                    encrypted_secret, iv, tag
                FROM http_api_connections 
                WHERE id = $1 AND user_id = $2 
                LIMIT 1
                """,
                connection_id,
                user_id
            )
            
            if not row:
                logger.warning(f"Connection {connection_id} not found or unauthorized for user {user_id}")
                _connection_cache[cache_key] = None
                return None
            
            connection_data = {
                'id': row['id'],
                'userId': row['user_id'],
                'name': row['name'],
                'allowedHosts': self._normalize_allowed_hosts(row['allowed_hosts']),
                'authType': row['auth_type'],
                'authHeaderName': row['auth_header_name'],
                'authQueryParamName': row['auth_query_param_name'],
                'encryptedSecret': row['encrypted_secret'],
                'iv': row['iv'],
                'tag': row['tag'],
            }
            
            _connection_cache[cache_key] = connection_data
            return connection_data
            
        except Exception as e:
            logger.error(f"Failed to fetch connection {connection_id}: {e}")
            return None
        finally:
            if conn is not None:
                try:
                    await conn.close()
                except Exception:
                    pass
    
    async def decrypt_secret(self, connection_data: Dict[str, Any]) -> Optional[str]:
        """
        Decrypt the connection secret
        
        Args:
            connection_data: Connection data with encrypted_secret, iv, tag
            
        Returns:
            Decrypted secret or None if decryption fails
        """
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
            logger.error(f"Failed to decrypt connection secret: {e}")
            return None
    
    async def validate_host_for_connection(
        self,
        connection_id: str,
        user_id: str,
        host: str
    ) -> bool:
        """
        Validate that a host is allowed for a connection
        
        Args:
            connection_id: Connection ID
            user_id: User ID
            host: Host to validate
            
        Returns:
            True if host is allowed
        """
        from utils.ssrf import is_host_allowed
        
        connection = await self.get_connection(connection_id, user_id)
        if not connection:
            return False
        
        allowed_hosts = connection.get('allowedHosts', [])
        if not allowed_hosts:
            # No restrictions if allowedHosts is empty
            return True
        
        return is_host_allowed(host, allowed_hosts)
