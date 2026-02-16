"""
Database Service for writing enriched results to PostgreSQL
"""

import json
import logging
from typing import Any, Optional

import asyncpg

from utils.secrets import get_database_credentials

logger = logging.getLogger(__name__)


class PostgresService:
    """
    Service for PostgreSQL database operations
    """
    
    def __init__(self):
        self._pool = None
    
    async def _get_pool(self):
        """Get or create connection pool"""
        if self._pool is None:
            db_creds = await get_database_credentials()
            if not db_creds or not isinstance(db_creds, dict):
                raise Exception("get_database_credentials returned None or non-dict")
            
            neon_url = db_creds.get('NEON_LISTS_DATABASE_URL') or db_creds.get('NEON_DATABASE_URL')

            if not neon_url:
                raise Exception("NEON_LISTS_DATABASE_URL / NEON_DATABASE_URL not configured")
            
            if neon_url.startswith('postgresql+asyncpg://'):
                neon_url = neon_url.replace('postgresql+asyncpg://', 'postgresql://', 1)
            
            self._pool = await asyncpg.create_pool(
                neon_url,
                min_size=1,
                max_size=5,
                command_timeout=30
            )
        
        return self._pool
    
    async def close(self):
        """Close the connection pool"""
        if self._pool is not None:
            await self._pool.close()
            self._pool = None
    
    async def write_enriched_result(
        self,
        list_id: str,
        row_id: str,
        column_key: str,
        enriched_value: Any,
        sources: Optional[Any] = None
    ) -> bool:
        """
        Write enriched result to list_rows.data JSONB column
        
        Uses JSONB concatenation to update specific column without overwriting others
        
        Args:
            list_id: List ID
            row_id: Row ID
            column_key: Column key to update
            enriched_value: The enriched value to store
            sources: Optional sources metadata
            
        Returns:
            True if successful, False otherwise
        """
        try:
            pool = await self._get_pool()
            
            # Build the value to store
            if sources:
                value_to_store = {
                    'value': enriched_value,
                    'sources': sources
                }
            else:
                value_to_store = enriched_value
            
            # Create the update object
            update_data = {column_key: value_to_store}
            
            async with pool.acquire() as conn:
                # Update using JSONB concatenation
                result = await conn.execute(
                    """
                    UPDATE list_rows
                    SET data = COALESCE(data, '{}'::jsonb) || $1::jsonb
                    WHERE id = $2 AND list_id = $3
                    """,
                    json.dumps(update_data),
                    row_id,
                    list_id
                )
                
                # Check if row was updated
                if result == 'UPDATE 0':
                    logger.warning(f"No row found to update: list_id={list_id}, row_id={row_id}")
                    return False
                
                logger.info(f"Successfully wrote result for row {row_id}, column {column_key}")
                return True
                
        except Exception as e:
            logger.error(f"Failed to write enriched result: {e}")
            return False
