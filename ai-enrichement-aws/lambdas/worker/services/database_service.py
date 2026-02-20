"""
Database service for writing enriched results to Neon PostgreSQL
Uses PgBouncer pooled connections for Lambda optimization
"""

import logging
from typing import Dict, Any, List, Optional
from contextlib import asynccontextmanager
from sqlalchemy import text, update
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
from sqlalchemy.pool import NullPool
from sqlalchemy.ext.automap import automap_base

from utils.errors import DatabaseError
from utils.secrets import get_database_credentials

logger = logging.getLogger(__name__)

# Automap base for reflecting tables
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
        
        NEON_DATABASE_URL from Secrets Manager may already point to a pooled
        (PgBouncer) endpoint. We simply normalize it to the asyncpg dialect
        expected by SQLAlchemy without adding extra query parameters.
        """
        
        try:
            # Get database credentials from Secrets Manager
            db_creds = await get_database_credentials()
            
            neon_url = db_creds.get('NEON_LISTS_DATABASE_URL') or db_creds.get('NEON_DATABASE_URL')
            if not neon_url:
                raise DatabaseError("NEON_LISTS_DATABASE_URL / NEON_DATABASE_URL not found in secrets")
            
            # Convert to asyncpg format if needed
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
            
            # Lambda-optimized engine configuration
            self.async_engine = create_async_engine(
                connection_string,
                poolclass=NullPool,  # No connection pooling in Lambda (PgBouncer handles it)
                pool_pre_ping=True,   # Verify connections before use
                echo=False,           # Set to True for SQL debugging
                future=True,
                # Lambda-specific optimizations
                connect_args={
                    "server_settings": {
                        "application_name": "enrichment-worker-lambda",
                        "jit": "off"  # Disable JIT for faster queries
                    },
                    "timeout": 10,  # Connection timeout
                    "command_timeout": 30  # Command timeout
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
                # Only reflect the tables we need
                Base.prepare(
                    autoload_with=sync_conn,
                    reflect=True,
                    schema=None
                )
            
            async with self.async_engine.connect() as conn:
                await conn.run_sync(do_reflect)
            
            # Map the tables we need
            self._models = {
                'list_rows': Base.classes.list_rows,
                'list_columns': Base.classes.list_columns,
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
        enriched_value: str,
        sources: List[Dict[str, str]] = None
    ) -> bool:
        """
        Write enriched result to list_rows.data JSONB field
        Uses PostgreSQL JSONB update to merge new data with existing row data
        
        Args:
            list_id: List identifier
            row_id: Row identifier
            column_key: Column key for the enriched value
            enriched_value: The enriched result text
            sources: Optional list of sources with title and url
            
        Returns:
            True if write successful
        """
        
        try:
            await self._reflect_models()
            ListRows = self._models['list_rows']
            
            # Prepare the value to store in JSONB
            # If sources is None, store a plain string value (used by string-only columns).
            # Otherwise, store the legacy object shape with sources.
            if sources is None:
                value_data = enriched_value
            else:
                value_data = {
                    'value': enriched_value,
                    'sources': sources or []
                }
            
            logger.info(f"Writing enriched result for row {row_id}, column {column_key}")
            
            async with self.get_session() as session:
                # Use JSONB merge operator (||) to update the data field
                # This merges the new column data with existing row data
                stmt = (
                    update(ListRows)
                    .where(ListRows.id == row_id)
                    .values(data=ListRows.data.op('||')({column_key: value_data}))
                )
                
                result = await session.execute(stmt)
                
                # Check if row was updated
                if result.rowcount == 0:
                    logger.warning(f"No row found with id {row_id} - may have been deleted")
                    return False
                
                logger.info(f"Successfully wrote enriched result to row {row_id}")
                return True
                
        except Exception as e:
            logger.error(f"Failed to write enriched result: {e}")
            raise DatabaseError(f"Failed to write result: {str(e)}")
    
    async def update_column_metadata(
        self,
        list_id: str,
        column_key: str,
        column_kind: str = 'raven'
    ) -> bool:
        """
        Update column metadata to mark as enriched column
        
        Args:
            list_id: List identifier
            column_key: Column key to update
            column_kind: Column type ('raven', 'aitext', 'enrichment')
            
        Returns:
            True if update successful
        """
        
        try:
            await self._reflect_models()
            ListColumns = self._models['list_columns']
            
            async with self.get_session() as session:
                stmt = (
                    update(ListColumns)
                    .where(
                        (ListColumns.list_id == list_id) &
                        (ListColumns.key == column_key)
                    )
                    .values(column_kind=column_kind)
                )
                
                result = await session.execute(stmt)
                
                if result.rowcount > 0:
                    logger.info(f"Updated column {column_key} to type '{column_kind}'")
                    return True
                else:
                    logger.warning(f"Column {column_key} not found for list {list_id}")
                    return False
                    
        except Exception as e:
            logger.error(f"Failed to update column metadata: {e}")
            return False
    
    async def batch_write_enriched_results(
        self,
        list_id: str,
        updates: List[Dict[str, Any]]
    ) -> int:
        """
        Batch write multiple enriched results (for future optimization)
        
        Args:
            list_id: List identifier
            updates: List of update dictionaries with row_id, column_key, value, sources
            
        Returns:
            Number of successfully written rows
        """
        
        if not updates:
            return 0
        
        try:
            await self._reflect_models()
            ListRows = self._models['list_rows']
            
            written_count = 0
            
            async with self.get_session() as session:
                for update_data in updates:
                    row_id = update_data['row_id']
                    column_key = update_data['column_key']
                    value_data = {
                        'value': update_data['enriched_value'],
                        'sources': update_data.get('sources', [])
                    }
                    
                    stmt = (
                        update(ListRows)
                        .where(ListRows.id == row_id)
                        .values(data=ListRows.data.op('||')({column_key: value_data}))
                    )
                    
                    result = await session.execute(stmt)
                    if result.rowcount > 0:
                        written_count += 1
                
                logger.info(f"Batch write completed: {written_count}/{len(updates)} rows written")
                return written_count
                
        except Exception as e:
            logger.error(f"Batch write failed: {e}")
            raise DatabaseError(f"Batch write failed: {str(e)}")
    
    # Credit costs per task type (must match frontend CREDIT_COSTS)
    CREDIT_COSTS = {
        'eagle': 2,
        'scrape_answer': 2,
        'raven': 2,
        'falcon': 2,
        'falcon_v2': 2,
        'hawk': 1,
        'aitext': 1,
        'http_api': 1,
        'integration': 1,
    }

    async def refund_failed_task_credits(
        self,
        user_id: str,
        job_id: str,
        task_type: str,
        failed_count: int
    ) -> bool:
        """
        Refund credits for failed tasks after job completion.

        Args:
            user_id: User identifier
            job_id: Job identifier
            task_type: Type of task (eagle, scrape_answer, etc.)
            failed_count: Number of failed tasks

        Returns:
            True if refund was successful
        """

        if failed_count <= 0:
            return True

        cost_per_task = self.CREDIT_COSTS.get(task_type, 0)
        refund_amount = cost_per_task * failed_count

        if refund_amount <= 0:
            return True

        try:
            await self._initialize_engine()

            async with self.async_session_factory() as session:
                try:
                    # Get current user credits
                    result = await session.execute(
                        text('SELECT balance FROM user_credits WHERE "user_id" = :user_id'),
                        {"user_id": user_id}
                    )
                    row = result.fetchone()

                    if not row:
                        logger.warning(f"No credit record found for user {user_id}")
                        return False

                    current_balance = float(row[0])
                    new_balance = current_balance + refund_amount

                    # Update balance
                    await session.execute(
                        text(
                            'UPDATE user_credits SET balance = :new_balance, '
                            '"updated_at" = CURRENT_TIMESTAMP '
                            'WHERE "user_id" = :user_id'
                        ),
                        {"new_balance": str(new_balance), "user_id": user_id}
                    )

                    # Create refund transaction record
                    import json
                    meta = json.dumps({
                        "jobId": job_id,
                        "taskType": task_type,
                        "failedCount": failed_count,
                        "costPerTask": cost_per_task,
                        "reason": "failed_tasks",
                        "source": "aws_worker"
                    })

                    await session.execute(
                        text(
                            'INSERT INTO credit_transactions '
                            '(id, "user_id", type, amount, meta, "created_at") '
                            'VALUES (gen_random_uuid(), :user_id, :type, :amount, :meta::jsonb, CURRENT_TIMESTAMP)'
                        ),
                        {
                            "user_id": user_id,
                            "type": "refund",
                            "amount": str(refund_amount),
                            "meta": meta
                        }
                    )

                    await session.commit()

                    logger.info(
                        f"Refunded {refund_amount} credits to user {user_id} "
                        f"for {failed_count} failed tasks in job {job_id}"
                    )
                    return True

                except Exception as e:
                    await session.rollback()
                    logger.error(f"Failed to refund credits: {e}")
                    return False
                finally:
                    await session.close()

        except Exception as e:
            logger.error(f"Error in refund_failed_task_credits: {e}")
            return False

    async def close(self):
        """
        Close database connections (called on Lambda shutdown)
        """

        if self.async_engine:
            await self.async_engine.dispose()
            logger.info("PostgreSQL connections closed")

