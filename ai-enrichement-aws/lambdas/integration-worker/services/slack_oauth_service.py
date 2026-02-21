"""
Slack OAuth Service for AWS Lambda Integration Worker
Handles OAuth token management for Slack API calls
Note: Slack tokens don't expire, so no refresh logic needed
"""

import logging
import json
from typing import Dict, Any, Optional
import asyncpg

from utils.encryption import decrypt
from utils.secrets import get_database_credentials

logger = logging.getLogger(__name__)

_slack_credentials_cache: Dict[str, Dict[str, Any]] = {}


class SlackOAuthService:
    """
    Service for managing Slack OAuth credentials in AWS Lambda
    Slack tokens don't expire, so this mainly handles token retrieval
    """
    
    def __init__(self):
        pass
    
    async def get_connection(
        self,
        connection_id: str,
        user_id: str
    ) -> Optional[Dict[str, Any]]:
        """
        Fetch Slack OAuth connection from database
        
        Args:
            connection_id: Integration connection ID
            user_id: User ID to validate ownership
            
        Returns:
            Connection data dict or None if not found
        """
        cache_key = f"slack:{connection_id}:{user_id}"
        if cache_key in _slack_credentials_cache:
            return _slack_credentials_cache[cache_key]
        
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
                    encrypted_secret, iv, tag,
                    created_at, updated_at
                FROM integration_connections 
                WHERE id = $1 AND user_id = $2 AND provider_key = 'slack'
                LIMIT 1
                """,
                connection_id,
                user_id
            )
            
            if not row:
                logger.warning(f"Slack connection {connection_id} not found for user {user_id}")
                _slack_credentials_cache[cache_key] = None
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
            
            _slack_credentials_cache[cache_key] = connection_data
            return connection_data
            
        except Exception as e:
            logger.error(f"Failed to fetch Slack connection {connection_id}: {e}")
            return None
        finally:
            if conn is not None:
                try:
                    await conn.close()
                except Exception:
                    pass
    
    async def get_access_token(
        self,
        connection_id: str,
        user_id: str
    ) -> str:
        """
        Get Slack access token
        
        Note: Slack tokens don't expire, so no refresh logic needed
        
        Args:
            connection_id: Integration connection ID
            user_id: User ID
            
        Returns:
            Access token string
        """
        # Fetch connection
        connection_data = await self.get_connection(connection_id, user_id)
        if not connection_data:
            raise Exception(f"Slack connection {connection_id} not found")
        
        # Decrypt token data
        token_data_str = await decrypt(
            connection_data['encryptedSecret'],
            connection_data['iv'],
            connection_data['tag']
        )
        token_data = json.loads(token_data_str)
        
        access_token = token_data.get('access_token')
        if not access_token:
            raise Exception("No access token found in Slack connection")
        
        return access_token
    
    async def get_token_data(
        self,
        connection_id: str,
        user_id: str
    ) -> Dict[str, Any]:
        """
        Get full Slack token data including team info
        
        Args:
            connection_id: Integration connection ID
            user_id: User ID
            
        Returns:
            Full token data dict with access_token, team_id, team_name, etc.
        """
        connection_data = await self.get_connection(connection_id, user_id)
        if not connection_data:
            raise Exception(f"Slack connection {connection_id} not found")
        
        token_data_str = await decrypt(
            connection_data['encryptedSecret'],
            connection_data['iv'],
            connection_data['tag']
        )
        return json.loads(token_data_str)


# Singleton instance
_slack_service_instance: Optional[SlackOAuthService] = None


def get_slack_oauth_service() -> SlackOAuthService:
    global _slack_service_instance
    if _slack_service_instance is None:
        _slack_service_instance = SlackOAuthService()
    return _slack_service_instance
