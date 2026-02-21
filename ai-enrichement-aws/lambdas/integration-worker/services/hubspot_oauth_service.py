"""
HubSpot OAuth Service for AWS Lambda Integration Worker
Handles OAuth token management and refresh for HubSpot API calls
"""

import logging
import json
from datetime import datetime
from typing import Dict, Any, Optional
import asyncpg
import aiohttp

from utils.encryption import decrypt, encrypt_token
from utils.secrets import get_database_credentials

logger = logging.getLogger(__name__)

_hubspot_credentials_cache: Dict[str, Dict[str, Any]] = {}


class HubSpotOAuthService:
    """
    Service for managing HubSpot OAuth credentials in AWS Lambda
    Handles token refresh and persistence to database
    """
    
    def __init__(self):
        self.client_id: Optional[str] = None
        self.client_secret: Optional[str] = None
        self._secrets_loaded = False
    
    async def _load_hubspot_credentials(self):
        """Load HubSpot OAuth client credentials from database secrets"""
        if self._secrets_loaded:
            return
        
        secrets = await get_database_credentials()
        if not secrets or not isinstance(secrets, dict):
            raise Exception("Failed to load database credentials")
        
        self.client_id = secrets.get('HUBSPOT_CLIENT_ID')
        self.client_secret = secrets.get('HUBSPOT_CLIENT_SECRET')
        
        if not self.client_id or not self.client_secret:
            raise Exception("HUBSPOT_CLIENT_ID or HUBSPOT_CLIENT_SECRET not found in secrets")
        
        self._secrets_loaded = True
        logger.info("HubSpot OAuth credentials loaded successfully")
    
    async def get_connection(
        self,
        connection_id: str,
        user_id: str
    ) -> Optional[Dict[str, Any]]:
        """
        Fetch HubSpot OAuth connection from database
        
        Args:
            connection_id: Integration connection ID
            user_id: User ID to validate ownership
            
        Returns:
            Connection data dict or None if not found
        """
        cache_key = f"hubspot:{connection_id}:{user_id}"
        if cache_key in _hubspot_credentials_cache:
            return _hubspot_credentials_cache[cache_key]
        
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
                WHERE id = $1 AND user_id = $2 AND provider_key = 'hubspot'
                LIMIT 1
                """,
                connection_id,
                user_id
            )
            
            if not row:
                logger.warning(f"HubSpot connection {connection_id} not found for user {user_id}")
                _hubspot_credentials_cache[cache_key] = None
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
            
            _hubspot_credentials_cache[cache_key] = connection_data
            return connection_data
            
        except Exception as e:
            logger.error(f"Failed to fetch HubSpot connection {connection_id}: {e}")
            return None
        finally:
            if conn is not None:
                try:
                    await conn.close()
                except Exception:
                    pass
    
    async def get_valid_access_token(
        self,
        connection_id: str,
        user_id: str
    ) -> str:
        """
        Get valid HubSpot access token, refreshing if expired
        
        Args:
            connection_id: Integration connection ID
            user_id: User ID
            
        Returns:
            Valid access token string
        """
        await self._load_hubspot_credentials()
        
        # Fetch connection
        connection_data = await self.get_connection(connection_id, user_id)
        if not connection_data:
            raise Exception(f"HubSpot connection {connection_id} not found")
        
        # Decrypt token data
        token_data_str = await decrypt(
            connection_data['encryptedSecret'],
            connection_data['iv'],
            connection_data['tag']
        )
        token_data = json.loads(token_data_str)
        
        access_token = token_data.get('access_token')
        refresh_token = token_data.get('refresh_token')
        expires_at = token_data.get('expires_at', 0)
        
        # Check if expired (with 5 minute buffer)
        if datetime.now().timestamp() * 1000 > expires_at - 300000:
            if not refresh_token:
                raise Exception("HubSpot token expired and no refresh token available")
            
            logger.info(f"HubSpot token expired for connection {connection_id}, refreshing...")
            access_token = await self._refresh_token(connection_id, refresh_token, token_data)
            logger.info(f"HubSpot token refreshed successfully for connection {connection_id}")
        
        return access_token
    
    async def _refresh_token(
        self,
        connection_id: str,
        refresh_token: str,
        token_data: Dict[str, Any]
    ) -> str:
        """
        Refresh HubSpot access token
        
        Args:
            connection_id: Connection ID
            refresh_token: Refresh token
            token_data: Current token data (to preserve hub_id, etc.)
            
        Returns:
            New access token
        """
        async with aiohttp.ClientSession() as session:
            async with session.post(
                'https://api.hubapi.com/oauth/v1/token',
                data={
                    'grant_type': 'refresh_token',
                    'client_id': self.client_id,
                    'client_secret': self.client_secret,
                    'refresh_token': refresh_token,
                },
                headers={'Content-Type': 'application/x-www-form-urlencoded'}
            ) as response:
                if response.status != 200:
                    error_text = await response.text()
                    raise Exception(f"HubSpot token refresh failed: {error_text}")
                
                new_tokens = await response.json()
        
        # Update token data
        token_data['access_token'] = new_tokens['access_token']
        if 'refresh_token' in new_tokens:
            token_data['refresh_token'] = new_tokens['refresh_token']
        token_data['expires_at'] = datetime.now().timestamp() * 1000 + new_tokens['expires_in'] * 1000
        
        # Update in database
        await self._update_tokens(connection_id, token_data)
        
        # Clear cache
        for key in list(_hubspot_credentials_cache.keys()):
            if key.startswith(f"hubspot:{connection_id}:"):
                del _hubspot_credentials_cache[key]
        
        return new_tokens['access_token']
    
    async def _update_tokens(self, connection_id: str, token_data: Dict[str, Any]):
        """
        Update tokens in database after refresh
        """
        try:
            encrypted = await encrypt_token(json.dumps(token_data))
            
            db_creds = await get_database_credentials()
            neon_url = db_creds.get('NEON_LISTS_DATABASE_URL') or db_creds.get('NEON_DATABASE_URL')
            if neon_url.startswith('postgresql+asyncpg://'):
                neon_url = neon_url.replace('postgresql+asyncpg://', 'postgresql://', 1)
            
            conn = await asyncpg.connect(neon_url)
            try:
                await conn.execute(
                    """
                    UPDATE integration_connections
                    SET encrypted_secret = $1,
                        iv = $2,
                        tag = $3,
                        updated_at = NOW()
                    WHERE id = $4
                    """,
                    encrypted['encryptedData'],
                    encrypted['iv'],
                    encrypted['tag'],
                    connection_id
                )
                logger.info(f"Updated HubSpot tokens in database for connection {connection_id}")
            finally:
                await conn.close()
                
        except Exception as e:
            logger.error(f"Failed to update HubSpot tokens in database: {e}")


# Singleton instance
_hubspot_service_instance: Optional[HubSpotOAuthService] = None


def get_hubspot_oauth_service() -> HubSpotOAuthService:
    global _hubspot_service_instance
    if _hubspot_service_instance is None:
        _hubspot_service_instance = HubSpotOAuthService()
    return _hubspot_service_instance
