"""
Database connection service for WebSocket Lambda
Same pattern as Orchestrator for consistency
"""

import json
import logging
import os
from contextlib import asynccontextmanager
from typing import Optional, AsyncGenerator, Dict, Any
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
from sqlalchemy.pool import NullPool
from sqlalchemy.ext.automap import automap_base
import boto3
from botocore.exceptions import ClientError

logger = logging.getLogger(__name__)

# Create automap base for reflecting better-auth tables
Base = automap_base()

class LambdaDatabaseManager:
    """
    Database manager optimized for AWS Lambda environment
    Uses Secrets Manager for credentials and maintains connection pooling
    Same implementation as Orchestrator Lambda
    """
    
    def __init__(self):
        self.async_engine = None
        self.async_session_factory = None
        self._connection_string = None
        self._models_reflected = False
        self._models = {}
        
        # AWS clients
        self.secrets_client = boto3.client('secretsmanager')
    
    async def _get_connection_string(self) -> str:
        """Get Neon connection string from AWS Secrets Manager"""
        if self._connection_string:
            return self._connection_string
        
        try:
            secret_name = os.environ.get('SECRETS_DATABASE', 'enrichment/database')
            
            logger.info(f"Retrieving database credentials from Secrets Manager: {secret_name}")
            
            response = self.secrets_client.get_secret_value(SecretId=secret_name)
            secret_data = json.loads(response['SecretString'])
            
            neon_url = secret_data.get('NEON_DATABASE_URL')
            if not neon_url:
                raise Exception("NEON_DATABASE_URL not found in secrets")
            
            # Cache the connection string for Lambda container reuse
            self._connection_string = neon_url
            
            logger.info("Successfully retrieved database connection string")
            return neon_url
            
        except ClientError as e:
            error_code = e.response['Error']['Code']
            logger.error(f"Failed to retrieve database secrets: {error_code}")
            raise Exception(f"Database configuration error: {error_code}")
        except json.JSONDecodeError as e:
            logger.error(f"Invalid JSON in database secret: {e}")
            raise Exception("Invalid database configuration format")
        except Exception as e:
            logger.error(f"Unexpected error retrieving database config: {e}")
            raise Exception("Database configuration unavailable")
    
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
                        "application_name": "enrichment-websocket-lambda",
                        "jit": "off"  # Disable JIT for faster cold starts
                    }
                }
            )
            
            self.async_session_factory = async_sessionmaker(
                self.async_engine,
                class_=AsyncSession,
                expire_on_commit=False
            )
            
            logger.info("Initialized async database connection for WebSocket Lambda")
            
        except Exception as e:
            logger.error(f"Failed to initialize database connection: {e}")
            raise Exception(f"Database initialization failed: {str(e)}")
    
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
                raise Exception(f"Database operation failed: {str(e)}")
            finally:
                await session.close()
    
    async def reflect_models(self) -> Dict[str, Any]:
        """
        Reflect better-auth tables from database
        Cached for Lambda container reuse
        """
        if self._models_reflected:
            return self._models
        
        try:
            await self.initialize_async()
            
            def do_reflect(sync_conn):
                Base.prepare(autoload_with=sync_conn, reflect=True)
            
            async with self.async_engine.connect() as conn:
                await conn.run_sync(do_reflect)
            
            # Map the tables we need for authentication
            self._models = {
                'user': Base.classes.user,
                'session': Base.classes.session,
            }
            
            self._models_reflected = True
            logger.info(f"Successfully reflected {len(self._models)} database models")
            
            return self._models
            
        except Exception as e:
            logger.error(f"Failed to reflect database models: {e}")
            raise Exception(f"Database schema reflection failed: {str(e)}")
    
    async def get_model(self, table_name: str):
        """Get a specific SQLAlchemy model by table name"""
        models = await self.reflect_models()
        if table_name not in models:
            raise Exception(f"Table '{table_name}' not found in reflected models")
        return models[table_name]
    
    async def close(self):
        """Close database connections (called on Lambda shutdown)"""
        if self.async_engine:
            await self.async_engine.dispose()
            logger.info("Closed database connections")

# Global database manager instance for Lambda container reuse
db_manager = LambdaDatabaseManager()
