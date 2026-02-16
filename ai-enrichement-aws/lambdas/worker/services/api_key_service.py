import logging
from typing import Optional, Dict, Tuple

import asyncpg

from utils.secrets import get_database_credentials
from utils.encryption import decrypt

logger = logging.getLogger(__name__)

_key_cache: Dict[Tuple[str, str], Optional[str]] = {}


class ApiKeyService:
    def __init__(self):
        pass

    async def get_user_api_key(self, user_id: str, service_name: str) -> Optional[str]:
        cache_key = (user_id, service_name)
        if cache_key in _key_cache:
            return _key_cache[cache_key]

        db_creds = await get_database_credentials()
        neon_url = db_creds.get('NEON_LISTS_DATABASE_URL') or db_creds.get('NEON_DATABASE_URL')
        if not neon_url:
            _key_cache[cache_key] = None
            return None

        if neon_url.startswith('postgresql+asyncpg://'):
            neon_url = neon_url.replace('postgresql+asyncpg://', 'postgresql://', 1)

        # asyncpg accepts postgresql://... URIs
        conn = None
        try:
            conn = await asyncpg.connect(neon_url)
            row = await conn.fetchrow(
                "SELECT encrypted_api_key, iv, tag FROM user_api_keys WHERE user_id = $1 AND service_name = $2 LIMIT 1",
                user_id,
                service_name
            )

            if not row:
                _key_cache[cache_key] = None
                return None

            decrypted_key = await decrypt(
                encrypted_data=row['encrypted_api_key'],
                iv=row['iv'],
                tag=row['tag']
            )

            _key_cache[cache_key] = decrypted_key
            return decrypted_key

        except Exception as e:
            logger.warning(f"Failed to retrieve user API key for service {service_name}: {e}")
            _key_cache[cache_key] = None
            return None

        finally:
            if conn is not None:
                try:
                    await conn.close()
                except Exception:
                    pass
