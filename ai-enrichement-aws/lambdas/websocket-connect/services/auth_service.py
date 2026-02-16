"""
WebSocket authentication service
Validates better-auth session tokens from query parameters
Follows same pattern as Orchestrator Lambda
"""

import logging
from urllib.parse import unquote
from typing import Optional
from datetime import datetime
from sqlalchemy import select, and_

from services.database import db_manager
from models.user import AuthenticatedUser

logger = logging.getLogger(__name__)


class WebSocketAuthService:
    """
    Service for validating better-auth sessions for WebSocket connections
    Same implementation as Orchestrator for consistency
    """

    def __init__(self):
        self.db_manager = db_manager


    async def validate_session_token(self, token: str) -> Optional[AuthenticatedUser]:
        """
        Validate better-auth session token from WebSocket query parameter
        Same implementation as Orchestrator Lambda

        Args:
            token: Session token from query parameter

        Returns:
            AuthenticatedUser object or None if invalid
        """

        logger.info(f"Starting WebSocket session validation for token: {token[:20]}...")

        if not token or not token.strip():
            logger.error("Session token is required")
            return None

        try:
            # Decode and extract token ID (same logic as Orchestrator)
            token_decoded = unquote(token)
            session_token = token_decoded.split('.')[0] if '.' in token_decoded else token_decoded

            logger.info(f"Extracted session token: {session_token[:20]}...")

            # Get reflected models (cached after first call)
            Session = await self.db_manager.get_model('session')
            User = await self.db_manager.get_model('user')

            async with self.db_manager.get_session() as db_session:
                current_time = datetime.utcnow()

                # Query session with user join - check expiration and email verification
                query = select(Session, User).join(
                    User, Session.user_id == User.id
                ).where(
                    and_(
                        Session.token == session_token,
                        Session.expires_at > current_time,  # Check expiration
                        User.email_verified == True  # Ensure email is verified
                    )
                )

                logger.info("Executing WebSocket session validation query...")

                result = await db_session.execute(query)
                session_data = result.first()

                if not session_data:
                    logger.warning("WebSocket auth failed: Invalid, expired, or unverified session")
                    return None

                session_obj, user_obj = session_data

                logger.info(f"WebSocket session validation successful for user: {user_obj.email}")

                # Return AuthenticatedUser model (same as Orchestrator)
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

        except Exception as e:
            logger.error(f"Error validating WebSocket session: {e}", exc_info=True)
            return None

    async def cleanup(self):
        """Cleanup database connections (optional - db_manager handles this)"""
        # Database manager handles cleanup automatically
        pass
