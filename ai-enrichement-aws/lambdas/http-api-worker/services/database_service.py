"""
Database service for writing enriched results to Neon PostgreSQL
Uses PgBouncer pooled connections for Lambda optimization
"""

import logging
import json
from typing import Dict, Any, List, Optional
from contextlib import asynccontextmanager
from sqlalchemy import text, update
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
from sqlalchemy.pool import NullPool
from sqlalchemy.ext.automap import automap_base

from utils.errors import DatabaseError
from utils.secrets import get_database_credentials

logger = logging.getLogger(__name__)

Base = automap_base()


class PostgresService:
    """
    Service for writing enriched results to Neon PostgreSQL
    Optimized for Lambda with PgBouncer connection pooling
    """
    
    def __init__(self):
        self.async_engine = None
        self.async_session_factory = None
        self._models_reflected = False
        self._models = {}
    
    async def _get_pooled_connection_string(self) -> str:
        """
        Get Neon asyncpg connection string.
        """
        
        try:
            db_creds = await get_database_credentials()
            
            neon_url = db_creds.get('NEON_LISTS_DATABASE_URL') or db_creds.get('NEON_DATABASE_URL')
            if not neon_url:
                raise DatabaseError("NEON_LISTS_DATABASE_URL / NEON_DATABASE_URL not found in secrets")
            
            if neon_url.startswith('postgresql://'):
                neon_url = neon_url.replace('postgresql://', 'postgresql+asyncpg://', 1)
            elif not neon_url.startswith('postgresql+asyncpg://'):
                neon_url = f'postgresql+asyncpg://{neon_url}'
            
            logger.info("Using Neon connection string from NEON_DATABASE_URL")
            return neon_url
            
        except Exception as e:
            logger.error(f"Failed to get pooled connection string: {e}")
            raise DatabaseError(f"Database configuration error: {str(e)}")
    
    async def _initialize_engine(self):
        """
        Initialize async engine with Lambda-optimized settings
        """
        
        if self.async_engine is not None:
            return
        
        try:
            connection_string = await self._get_pooled_connection_string()
            
            self.async_engine = create_async_engine(
                connection_string,
                poolclass=NullPool,
                pool_pre_ping=True,
                echo=False,
                future=True,
                connect_args={
                    "server_settings": {
                        "application_name": "http-api-worker-lambda",
                        "jit": "off"
                    },
                    "timeout": 10,
                    "command_timeout": 30
                }
            )
            
            self.async_session_factory = async_sessionmaker(
                self.async_engine,
                class_=AsyncSession,
                expire_on_commit=False
            )
            
            logger.info("PostgreSQL engine initialized with PgBouncer pooling")
            
        except Exception as e:
            logger.error(f"Failed to initialize PostgreSQL engine: {e}")
            raise DatabaseError(f"Database initialization failed: {str(e)}")
    
    async def _reflect_models(self):
        """
        Reflect list_rows and list_columns tables from database
        """
        
        if self._models_reflected:
            return
        
        try:
            await self._initialize_engine()
            
            def do_reflect(sync_conn):
                Base.prepare(
                    autoload_with=sync_conn,
                    reflect=True,
                    schema=None
                )
            
            async with self.async_engine.connect() as conn:
                await conn.run_sync(do_reflect)
            
            self._models = {
                'list_rows': Base.classes.list_rows,
                'list_columns': Base.classes.list_columns
            }
            
            self._models_reflected = True
            logger.info("Database models reflected successfully")
            
        except Exception as e:
            logger.error(f"Failed to reflect database models: {e}")
            raise DatabaseError(f"Schema reflection failed: {str(e)}")
    
    @asynccontextmanager
    async def get_session(self):
        """
        Get database session with automatic cleanup
        """
        
        await self._initialize_engine()
        
        async with self.async_session_factory() as session:
            try:
                yield session
                await session.commit()
            except Exception as e:
                await session.rollback()
                logger.error(f"Database session error: {e}")
                raise DatabaseError(f"Database operation failed: {str(e)}")
            finally:
                await session.close()
    
    async def write_enriched_result(
        self,
        list_id: str,
        row_id: str,
        column_key: str,
        enriched_value: Any,
        sources: List[Dict[str, str]] = None
    ) -> bool:
        """
        Write enriched result to list_rows.data JSONB field
        For HTTP API, stores full JSON response (no sources)
        """
        
        try:
            await self._reflect_models()
            ListRows = self._models['list_rows']
            
            # HTTP API stores full response as jsonb (sources is always None)
            value_data = enriched_value
            
            logger.info(f"Writing enriched result for row {row_id}, column {column_key}")
            
            async with self.get_session() as session:
                stmt = (
                    update(ListRows)
                    .where(ListRows.id == row_id)
                    .values(data=ListRows.data.op('||')({column_key: value_data}))
                )
                
                result = await session.execute(stmt)
                
                if result.rowcount == 0:
                    logger.warning(f"No row found with id {row_id} - may have been deleted")
                    return False
                
                logger.info(f"Successfully wrote enriched result to row {row_id}")
                return True
                
        except Exception as e:
            logger.error(f"Failed to write enriched result: {e}")
            raise DatabaseError(f"Failed to write result: {str(e)}")
    
    async def close(self):
        """
        Close database connections (called on Lambda shutdown)
        """
        
        if self.async_engine:
            await self.async_engine.dispose()
            logger.info("PostgreSQL connections closed")
