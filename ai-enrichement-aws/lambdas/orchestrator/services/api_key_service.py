"""
API Key service for fetching and decrypting user API keys from PostgreSQL
Queries user_api_keys table and decrypts using AES-256-GCM
"""

import logging
from typing import Optional, Dict
from sqlalchemy import select, and_

from .database import lists_db_manager
from models.user import AuthenticatedUser
from utils.encryption import decrypt
from utils.errors import DatabaseError

logger = logging.getLogger(__name__)


class ApiKeyService:
    """
    Service for managing user API keys
    Fetches encrypted keys from PostgreSQL and decrypts them
    """
    
    def __init__(self):
        self.db_manager = lists_db_manager  # user_api_keys lives in Lists DB
    
    async def get_user_api_key(
        self,
        user_id: str,
        service_name: str
    ) -> Optional[str]:
        """
        Get and decrypt a user's API key for a specific service
        
        Args:
            user_id: User identifier
            service_name: Service name (openai, gemini, anthropic, etc.)
            
        Returns:
            Decrypted API key or None if not found
        """
        
        logger.info(f"Fetching API key for user {user_id}, service: {service_name}")
        
        try:
            # Get user_api_keys model
            UserApiKeys = await self.db_manager.get_model('user_api_keys')
            
            async with self.db_manager.get_session() as db_session:
                # Query for the specific API key
                query = select(UserApiKeys).where(
                    and_(
                        UserApiKeys.user_id == user_id,
                        UserApiKeys.service_name == service_name
                    )
                )
                
                result = await db_session.execute(query)
                api_key_record = result.first()
                
                if not api_key_record:
                    logger.info(f"No API key found for user {user_id}, service {service_name}")
                    return None
                
                key_obj = api_key_record[0]
                
                # Decrypt the API key
                logger.info(f"Decrypting API key for service {service_name}")
                decrypted_key = await decrypt(
                    encrypted_data=key_obj.encrypted_api_key,
                    iv=key_obj.iv,
                    tag=key_obj.tag
                )
                
                logger.info(f"Successfully decrypted API key for service {service_name}")
                return decrypted_key
                
        except Exception as e:
            logger.error(f"Failed to retrieve API key for {service_name}: {e}")
            return None
    
    async def get_llm_api_keys(
        self,
        user_id: str,
        provider: Optional[str] = None
    ) -> Dict[str, Optional[str]]:
        """
        Get all LLM API keys for a user
        If provider specified, only fetch that provider's key
        
        Args:
            user_id: User identifier
            provider: Optional specific provider (openai, gemini, anthropic)
            
        Returns:
            Dictionary with provider names as keys and decrypted API keys as values
            Example: {'openai': 'sk-...', 'gemini': None, 'anthropic': 'sk-ant-...'}
        """
        
        logger.info(f"Fetching LLM API keys for user {user_id}" + 
                   (f", provider: {provider}" if provider else " (all providers)"))
        
        api_keys = {}
        
        if provider:
            # Fetch only the specified provider
            providers = [provider]
        else:
            # Fetch all LLM providers
            providers = ['openai', 'gemini', 'anthropic']
        
        for provider_name in providers:
            try:
                key = await self.get_user_api_key(user_id, provider_name)
                api_keys[provider_name] = key
                
                if key:
                    logger.info(f"Retrieved {provider_name} API key for user")
                else:
                    logger.debug(f"No {provider_name} API key configured for user")
                    
            except Exception as e:
                logger.error(f"Error fetching {provider_name} API key: {e}")
                api_keys[provider_name] = None
        
        return api_keys
    
    async def has_user_api_key(
        self,
        user_id: str,
        service_name: str
    ) -> bool:
        """
        Check if user has an API key configured for a service
        
        Args:
            user_id: User identifier
            service_name: Service name
            
        Returns:
            True if user has a key configured
        """
        
        try:
            UserApiKeys = await self.db_manager.get_model('user_api_keys')
            
            async with self.db_manager.get_session() as db_session:
                query = select(UserApiKeys.id).where(
                    and_(
                        UserApiKeys.user_id == user_id,
                        UserApiKeys.service_name == service_name
                    )
                )
                
                result = await db_session.execute(query)
                exists = result.first() is not None
                
                logger.debug(f"User {user_id} has {service_name} key: {exists}")
                return exists
                
        except Exception as e:
            logger.error(f"Error checking API key existence: {e}")
            return False

