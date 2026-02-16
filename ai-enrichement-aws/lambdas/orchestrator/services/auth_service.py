"""
Authentication service for Orchestrator Lambda
Adapted from existing better-auth validation pattern for AWS Lambda environment
"""

import logging
from datetime import datetime
from typing import Optional, Dict, Any
from urllib.parse import unquote
from sqlalchemy import select, and_

from services.database import main_db_manager, lists_db_manager
from models.user import AuthenticatedUser, ListAccess
from utils.errors import AuthenticationError, AuthorizationError, DatabaseError
from utils.constants import ERROR_CODES

logger = logging.getLogger(__name__)


class AuthService:
    """
    Authentication service handling better-auth session validation
    Adapted from your existing auth_validation.py for Lambda environment
    """
    
    def __init__(self):
        self.db_manager = main_db_manager        # user, session (Main DB)
        self.lists_db_manager = lists_db_manager  # lists (Lists DB)
    
    async def validate_session_token(self, session_token: str) -> AuthenticatedUser:
        """
        Validate session token against better-auth database
        Adapted from your validate_session_from_database function
        
        Args:
            session_token: Session token from Authorization header
            
        Returns:
            AuthenticatedUser object with validated user data
            
        Raises:
            AuthenticationError: If session is invalid or expired
        """
        logger.info(f"Starting session validation for token: {session_token[:20]}...")
        
        if not session_token or not session_token.strip():
            raise AuthenticationError("Session token is required")
        
        try:
            # Get reflected models
            Session = await self.db_manager.get_model('session')
            User = await self.db_manager.get_model('user')
            
            async with self.db_manager.get_session() as db_session:
                current_time = datetime.utcnow()
                
                # Query session with user join - check expiration and email verification
                # Exact same logic as your existing code
                query = select(Session, User).join(
                    User, Session.user_id == User.id
                ).where(
                    and_(
                        Session.token == session_token,
                        Session.expires_at > current_time,  # Check expiration
                        User.email_verified == True  # Ensure email is verified
                    )
                )
                
                logger.info("Executing session validation query...")
                
                result = await db_session.execute(query)
                session_data = result.first()
                
                if not session_data:
                    # Enhanced debugging like your existing code
                    await self._debug_failed_session(db_session, Session, User, session_token, current_time)
                    
                    raise AuthenticationError("Invalid, expired, or unverified session")
                
                session_obj, user_obj = session_data
                
                logger.info(f"Session validation successful for user: {user_obj.email}")
                
                # Return AuthenticatedUser model
                return AuthenticatedUser(
                    id=user_obj.id,
                    email=user_obj.email,
                    name=user_obj.name,
                    image=user_obj.image,
                    email_verified=user_obj.email_verified,
                    created_at=user_obj.created_at,
                    session_id=session_obj.id,
                    session_expires_at=session_obj.expires_at
                )
                
        except AuthenticationError:
            # Re-raise authentication errors as-is
            raise
        except Exception as e:
            logger.error(f"Unexpected error during session validation: {e}")
            raise AuthenticationError("Session validation failed")
    
    async def _debug_failed_session(self, db_session, Session, User, session_token: str, current_time: datetime):
        """
        Debug failed session validation - same logic as your existing code
        """
        try:
            # Check if token exists
            token_check = select(Session).where(Session.token == session_token)
            token_result = await db_session.execute(token_check)
            token_exists = token_result.first()
            
            if not token_exists:
                logger.error("Session token not found in database")
            elif token_exists[0].expires_at <= current_time:
                logger.error(f"Session expired. Expires: {token_exists[0].expires_at}, Current: {current_time}")
            else:
                # Check user email verification
                user_check = select(User).where(User.id == token_exists[0].user_id)
                user_result = await db_session.execute(user_check)
                user_data = user_result.first()
                if user_data:
                    logger.error(f"User email not verified. Email verified: {user_data[0].email_verified}")
                else:
                    logger.error("User not found for session")
                    
        except Exception as e:
            logger.error(f"Error during session debug: {e}")
    
    async def check_list_access(self, user_id: str, list_id: str) -> ListAccess:
        """
        Verify user has access to the specified list
        
        Args:
            user_id: Authenticated user ID
            list_id: List ID to check access for
            
        Returns:
            ListAccess object with access details
            
        Raises:
            AuthorizationError: If user lacks access to the list
        """
        logger.info(f"Checking list access for user {user_id}, list {list_id}")
        
        try:
            Lists = await self.lists_db_manager.get_model('lists')

            async with self.lists_db_manager.get_session() as db_session:
                # Query list with ownership check
                query = select(Lists).where(
                    and_(
                        Lists.id == list_id,
                        Lists.user_id == user_id  # Only owner can access for now
                    )
                )
                
                result = await db_session.execute(query)
                list_data = result.first()
                
                if not list_data:
                    logger.error(f"List {list_id} not found or user {user_id} lacks access")
                    raise AuthorizationError(f"List not found or access denied")
                
                list_obj = list_data[0]
                
                logger.info(f"List access validated for user {user_id}, list {list_obj.name}")
                
                return ListAccess(
                    list_id=list_obj.id,
                    user_id=user_id,
                    list_name=list_obj.name,
                    list_owner_id=list_obj.user_id,
                    has_access=True
                )
                
        except AuthorizationError:
            raise
        except Exception as e:
            logger.error(f"Error checking list access: {e}")
            raise DatabaseError("List access validation failed")
    
    def extract_session_token(self, authorization_header: str) -> str:
        """
        Extract and process session token from Authorization header
        Handles the better-auth token format (token ID before the dot)
        
        Args:
            authorization_header: Full Authorization header value
            
        Returns:
            Processed session token for database lookup
            
        Raises:
            AuthenticationError: If header format is invalid
        """
        if not authorization_header:
            raise AuthenticationError("Authorization header required")
        
        # Remove 'Bearer ' prefix
        if not authorization_header.startswith('Bearer '):
            raise AuthenticationError("Invalid authorization header format")
        
        token_raw = authorization_header[7:]  # Remove 'Bearer ' (7 characters)
        
        if not token_raw:
            raise AuthenticationError("Session token is empty")
        
        logger.info(f"Raw token length: {len(token_raw)}")
        
        # URL decode the token (same as your existing code)
        token_decoded = unquote(token_raw)
        logger.info(f"URL decoded token length: {len(token_decoded)}")
        
        # Extract token ID (part before the dot) - better-auth stores only the ID
        session_token = token_decoded.split('.')[0]
        logger.info(f"Extracted token ID: {session_token[:10]}... (length: {len(session_token)})")
        
        return session_token
    
    async def authenticate_request(self, authorization_header: str, list_id: str = None) -> AuthenticatedUser:
        """
        Complete authentication flow for API requests
        
        Args:
            authorization_header: Authorization header from API Gateway
            list_id: Optional list ID for access validation
            
        Returns:
            AuthenticatedUser with validated session and list access
            
        Raises:
            AuthenticationError: If authentication fails
            AuthorizationError: If list access is denied
        """
        logger.info("Starting complete authentication flow")
        
        # Extract session token
        session_token = self.extract_session_token(authorization_header)
        
        # Validate session
        user = await self.validate_session_token(session_token)
        
        # Check list access if list_id provided
        if list_id:
            await self.check_list_access(user.id, list_id)
        
        logger.info(f"Authentication complete for user: {user.email}")
        return user
