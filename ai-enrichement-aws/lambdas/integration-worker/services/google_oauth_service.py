"""
Google OAuth Service for AWS Lambda Integration Worker
Handles OAuth token management and refresh for Google API calls
"""

import logging
from datetime import datetime
from typing import Dict, Any, Optional
import asyncpg
from google.oauth2.credentials import Credentials
from google.auth.transport.requests import Request

from utils.encryption import decrypt, get_encryption_key
from utils.secrets import get_database_credentials
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
import base64

logger = logging.getLogger(__name__)

_google_credentials_cache: Dict[str, Dict[str, Any]] = {}


class GoogleOAuthService:
    """
    Service for managing Google OAuth credentials in AWS Lambda
    Handles token refresh and persistence to database
    """
    
    def __init__(self):
        self.client_id: Optional[str] = None
        self.client_secret: Optional[str] = None
        self._secrets_loaded = False
    
    async def _load_google_credentials(self):
        """Load Google OAuth client credentials from database secrets"""
        if self._secrets_loaded:
            return
        
        secrets = await get_database_credentials()
        if not secrets or not isinstance(secrets, dict):
            raise Exception("Failed to load database credentials")
        
        self.client_id = secrets.get('GOOGLE_CLIENT_ID')
        self.client_secret = secrets.get('GOOGLE_CLIENT_SECRET')
        
        if not self.client_id or not self.client_secret:
            raise Exception("GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET not found in secrets")
        
        self._secrets_loaded = True
        logger.info("Google OAuth credentials loaded successfully")
    
    async def get_connection(
        self,
        connection_id: str,
        user_id: str
    ) -> Optional[Dict[str, Any]]:
        """
        Fetch Google OAuth connection from database
        
        Args:
            connection_id: Google OAuth connection ID
            user_id: User ID to validate ownership
            
        Returns:
            Connection data dict or None if not found
        """
        cache_key = f"google:{connection_id}:{user_id}"
        if cache_key in _google_credentials_cache:
            return _google_credentials_cache[cache_key]
        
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
                    id, user_id, google_account_id, google_email,
                    encrypted_access_token, iv, tag,
                    encrypted_refresh_token, iv_refresh, tag_refresh,
                    token_expires_at, scopes, revoked_at
                FROM google_oauth_connections 
                WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
                LIMIT 1
                """,
                connection_id,
                user_id
            )
            
            if not row:
                logger.warning(f"Google OAuth connection {connection_id} not found or revoked for user {user_id}")
                _google_credentials_cache[cache_key] = None
                return None
            
            connection_data = {
                'id': row['id'],
                'userId': row['user_id'],
                'googleAccountId': row['google_account_id'],
                'googleEmail': row['google_email'],
                'encryptedAccessToken': row['encrypted_access_token'],
                'iv': row['iv'],
                'tag': row['tag'],
                'encryptedRefreshToken': row['encrypted_refresh_token'],
                'ivRefresh': row['iv_refresh'],
                'tagRefresh': row['tag_refresh'],
                'tokenExpiresAt': row['token_expires_at'],
                'scopes': row['scopes'],
            }
            
            _google_credentials_cache[cache_key] = connection_data
            return connection_data
            
        except Exception as e:
            logger.error(f"Failed to fetch Google OAuth connection {connection_id}: {e}")
            return None
        finally:
            if conn is not None:
                try:
                    await conn.close()
                except Exception:
                    pass
    
    async def get_valid_credentials(
        self,
        connection_id: str,
        user_id: str
    ) -> Credentials:
        """
        Get valid Google OAuth credentials, refreshing if expired
        
        Args:
            connection_id: Google OAuth connection ID
            user_id: User ID
            
        Returns:
            google.oauth2.credentials.Credentials object ready to use
        """
        await self._load_google_credentials()
        
        # Fetch connection
        connection_data = await self.get_connection(connection_id, user_id)
        if not connection_data:
            raise Exception(f"Google OAuth connection {connection_id} not found or revoked")
        
        # Decrypt tokens
        access_token = await decrypt(
            connection_data['encryptedAccessToken'],
            connection_data['iv'],
            connection_data['tag']
        )
        refresh_token = await decrypt(
            connection_data['encryptedRefreshToken'],
            connection_data['ivRefresh'],
            connection_data['tagRefresh']
        )
        
        # Parse expiry
        token_expires_at = connection_data.get('tokenExpiresAt')
        expiry = None
        if token_expires_at:
            if isinstance(token_expires_at, datetime):
                expiry = token_expires_at
            elif isinstance(token_expires_at, str):
                try:
                    expiry = datetime.fromisoformat(token_expires_at.replace('Z', '+00:00'))
                except Exception:
                    pass
        
        # Create credentials object
        credentials = Credentials(
            token=access_token,
            refresh_token=refresh_token,
            token_uri='https://oauth2.googleapis.com/token',
            client_id=self.client_id,
            client_secret=self.client_secret,
            scopes=connection_data['scopes'].split(' ') if connection_data['scopes'] else []
        )
        
        # Set expiry if available
        if expiry:
            credentials.expiry = expiry
        
        # Check if expired and refresh
        if credentials.expired and credentials.refresh_token:
            logger.info(f"Token expired for connection {connection_id}, refreshing...")
            credentials.refresh(Request())
            logger.info(f"Token refreshed successfully for connection {connection_id}")
            
            # Update tokens in database
            await self._update_tokens(connection_id, credentials)
        
        return credentials
    
    async def _update_tokens(self, connection_id: str, credentials: Credentials):
        """
        Update access token in database after refresh
        
        Args:
            connection_id: Google OAuth connection ID
            credentials: Updated credentials object
        """
        try:
            # Encrypt new access token
            key = await get_encryption_key()
            iv_bytes = AESGCM.generate_key(96)  # 12 bytes = 96 bits for IV
            aesgcm = AESGCM(key)
            
            access_token_bytes = credentials.token.encode('utf-8')
            encrypted_with_tag = aesgcm.encrypt(iv_bytes, access_token_bytes, None)
            
            # Split encrypted data and tag (last 16 bytes is tag)
            encrypted_bytes = encrypted_with_tag[:-16]
            tag_bytes = encrypted_with_tag[-16:]
            
            encrypted_b64 = base64.b64encode(encrypted_bytes).decode('utf-8')
            iv_b64 = base64.b64encode(iv_bytes).decode('utf-8')
            tag_b64 = base64.b64encode(tag_bytes).decode('utf-8')
            
            # Update database
            db_creds = await get_database_credentials()
            neon_url = db_creds.get('NEON_LISTS_DATABASE_URL') or db_creds.get('NEON_DATABASE_URL')
            if neon_url.startswith('postgresql+asyncpg://'):
                neon_url = neon_url.replace('postgresql+asyncpg://', 'postgresql://', 1)
            
            conn = await asyncpg.connect(neon_url)
            try:
                await conn.execute(
                    """
                    UPDATE google_oauth_connections
                    SET encrypted_access_token = $1,
                        iv = $2,
                        tag = $3,
                        token_expires_at = $4,
                        updated_at = NOW()
                    WHERE id = $5
                    """,
                    encrypted_b64,
                    iv_b64,
                    tag_b64,
                    credentials.expiry,
                    connection_id
                )
                logger.info(f"Updated access token in database for connection {connection_id}")
            finally:
                await conn.close()
                
        except Exception as e:
            logger.error(f"Failed to update tokens in database: {e}")
            # Don't raise - token refresh succeeded, update failure is not critical
