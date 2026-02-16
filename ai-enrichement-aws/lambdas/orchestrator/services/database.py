"""
Database connection service for Lambda environment
Adapted from existing Neon connection pattern with AWS Secrets Manager integration

Supports dual databases:
  - Main DB (NEON_DATABASE_URL): auth tables (user, session)
  - Lists DB (NEON_LISTS_DATABASE_URL): data tables (lists, user_api_keys)
"""

import json
import logging
from contextlib import asynccontextmanager
from typing import Optional, AsyncGenerator, Dict, Any, List
from sqlalchemy import create_engine, text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
from sqlalchemy.pool import NullPool
from sqlalchemy.ext.automap import automap_base
import boto3
from botocore.exceptions import ClientError

from utils.constants import get_config
from utils.errors import DatabaseError

logger = logging.getLogger(__name__)


class LambdaDatabaseManager:
    """
    Database manager optimized for AWS Lambda environment
    Uses Secrets Manager for credentials and maintains connection pooling

    Args:
        url_key: Key in Secrets Manager JSON to use for the connection URL
        app_name: Application name for PostgreSQL connection tracking
        tables: List of table names to reflect (None = reflect all)
    """

    def __init__(
        self,
        url_key: str = 'NEON_DATABASE_URL',
        app_name: str = 'enrichment-orchestrator-lambda',
        tables: Optional[List[str]] = None
    ):
        self.url_key = url_key
        self.app_name = app_name
        self.tables = tables
        self.async_engine = None
        self.async_session_factory = None
        self._connection_string = None
        self._models_reflected = False
        self._models = {}
        self._base = automap_base()  # Each instance gets its own Base

        # AWS clients
        self.secrets_client = boto3.client(
            'secretsmanager',
            region_name=get_config('AWS_REGION')
        )

    async def _get_connection_string(self) -> str:
        """Get Neon connection string from AWS Secrets Manager"""
        if self._connection_string:
            return self._connection_string

        try:
            secret_name = get_config('SECRETS_DATABASE')

            logger.info(f"Retrieving database credentials from Secrets Manager: {secret_name}")

            response = self.secrets_client.get_secret_value(SecretId=secret_name)
            secret_data = json.loads(response['SecretString'])

            # Try the configured URL key first, fall back to NEON_DATABASE_URL
            neon_url = secret_data.get(self.url_key) or secret_data.get('NEON_DATABASE_URL')
            if not neon_url:
                raise DatabaseError(f"{self.url_key} / NEON_DATABASE_URL not found in secrets")

            # Cache the connection string for Lambda container reuse
            self._connection_string = neon_url

            logger.info(f"Successfully retrieved database connection string (key: {self.url_key})")
            return neon_url

        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"Failed to retrieve database secrets: {error_code}")
            raise DatabaseError(f"Database configuration error: {error_code}")
        except json.JSONDecodeError as e:
            logger.error(f"Invalid JSON in database secret: {e}")
            raise DatabaseError("Invalid database configuration format")
        except Exception as e:
            logger.error(f"Unexpected error retrieving database config: {e}")
            raise DatabaseError("Database configuration unavailable")

    async def initialize_async(self):
        """Initialize async engine and session factory for Lambda"""
        if self.async_engine is not None:
            return

        try:
            connection_string = await self._get_connection_string()

            # Convert postgres:// to postgresql+asyncpg:// for async
            if connection_string.startswith('postgresql://'):
                async_connection_string = connection_string.replace(
                    'postgresql://', 'postgresql+asyncpg://', 1
                )
            else:
                async_connection_string = connection_string

            # Lambda-optimized engine configuration
            self.async_engine = create_async_engine(
                async_connection_string,
                poolclass=NullPool,  # No connection pooling in serverless
                pool_pre_ping=True,  # Verify connections
                pool_recycle=300,    # Recycle after 5 minutes
                echo=False,          # Set to True for SQL debugging
                future=True,
                # Lambda-specific optimizations
                connect_args={
                    "server_settings": {
                        "application_name": self.app_name,
                        "jit": "off"  # Disable JIT for faster cold starts
                    }
                }
            )

            self.async_session_factory = async_sessionmaker(
                self.async_engine,
                class_=AsyncSession,
                expire_on_commit=False
            )

            logger.info(f"Initialized async database connection for Lambda ({self.app_name})")

        except Exception as e:
            logger.error(f"Failed to initialize database connection: {e}")
            raise DatabaseError(f"Database initialization failed: {str(e)}")

    @asynccontextmanager
    async def get_session(self) -> AsyncGenerator[AsyncSession, None]:
        """Get async database session with automatic cleanup"""
        if self.async_session_factory is None:
            await self.initialize_async()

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

    async def reflect_models(self) -> Dict[str, Any]:
        """
        Reflect tables from database
        Only maps tables specified in self.tables (or all if None)
        """
        if self._models_reflected:
            return self._models

        try:
            await self.initialize_async()

            base = self._base

            def do_reflect(sync_conn):
                base.prepare(autoload_with=sync_conn, reflect=True)

            async with self.async_engine.connect() as conn:
                await conn.run_sync(do_reflect)

            # Map only the tables we need
            if self.tables:
                self._models = {}
                for table_name in self.tables:
                    try:
                        self._models[table_name] = getattr(base.classes, table_name)
                    except AttributeError:
                        logger.warning(f"Table '{table_name}' not found during reflection")
            else:
                # Fallback: map all reflected classes
                self._models = {cls.__table__.name: cls for cls in base.classes}

            self._models_reflected = True
            logger.info(f"Successfully reflected {len(self._models)} database models: {list(self._models.keys())}")

            return self._models

        except Exception as e:
            logger.error(f"Failed to reflect database models: {e}")
            raise DatabaseError(f"Database schema reflection failed: {str(e)}")

    async def get_model(self, table_name: str):
        """Get a specific SQLAlchemy model by table name"""
        models = await self.reflect_models()
        if table_name not in models:
            raise DatabaseError(f"Table '{table_name}' not found in reflected models")
        return models[table_name]

    async def health_check(self) -> bool:
        """Check database connectivity"""
        try:
            await self.initialize_async()

            async with self.async_engine.begin() as conn:
                result = await conn.execute(text("SELECT 1"))
                return result.scalar() == 1

        except Exception as e:
            logger.error(f"Database health check failed: {e}")
            return False

    async def close(self):
        """Close database connections (called on Lambda shutdown)"""
        if self.async_engine:
            await self.async_engine.dispose()
            logger.info(f"Closed database connections ({self.app_name})")


# Main DB: auth tables (user, session)
main_db_manager = LambdaDatabaseManager(
    url_key='NEON_DATABASE_URL',
    app_name='enrichment-orchestrator-main',
    tables=['user', 'session']
)

# Lists DB: data tables (lists, user_api_keys)
lists_db_manager = LambdaDatabaseManager(
    url_key='NEON_LISTS_DATABASE_URL',
    app_name='enrichment-orchestrator-lists',
    tables=['lists', 'user_api_keys']
)

# Backward-compat alias
db_manager = main_db_manager
