"""
Enrichment service for executing AI research and text generation tasks
Reuses Raven and AI Text implementations from main system
"""

import logging
import os
import re
from typing import Dict, Any
import asyncio

# Import from shared code
import sys
sys.path.append('/opt/python')  # Lambda layer path

from utils.errors import EnrichmentError, RateLimitError
from utils.constants import get_config
from utils.secrets import get_api_keys

logger = logging.getLogger(__name__)


def _extract_status_code(exc: Exception) -> int | None:
    status_code = getattr(exc, 'status_code', None)
    if isinstance(status_code, int):
        return status_code

    response = getattr(exc, 'response', None)
    response_status = getattr(response, 'status_code', None)
    if isinstance(response_status, int):
        return response_status

    return None


def _extract_retry_after_seconds(exc: Exception) -> int | None:
    response = getattr(exc, 'response', None)
    headers = getattr(response, 'headers', None)
    if isinstance(headers, dict):
        retry_after = headers.get('Retry-After') or headers.get('retry-after')
        if retry_after is not None:
            try:
                return int(retry_after)
            except Exception:
                return None
    return None


def _is_rate_limit_exception(exc: Exception) -> bool:
    status_code = _extract_status_code(exc)
    if status_code == 429:
        return True

    exc_name = exc.__class__.__name__.lower()
    if 'ratelimit' in exc_name or 'toomanyrequests' in exc_name or 'resourceexhausted' in exc_name:
        return True

    message = str(exc).lower()
    if '429' in message and ('too many request' in message or 'rate limit' in message):
        return True
    if 'resource_exhausted' in message or 'quota exceeded' in message:
        return True

    return False


def _guess_rate_limit_provider(exc: Exception, fallback: str | None) -> str:
    message = str(exc).lower()
    if 'brave' in message or 'api.search.brave.com' in message:
        return 'brave'
    if 'generativelanguage.googleapis.com' in message or 'gemini' in message:
        return 'gemini'
    if 'api.openai.com' in message or 'openai' in message:
        return 'openai'
    if 'api.anthropic.com' in message or 'anthropic' in message or 'claude' in message:
        return 'anthropic'
    return fallback or 'unknown'


def _extract_retry_after_seconds_from_message(message: str) -> int | None:
    if not isinstance(message, str) or not message:
        return None

    m = re.search(r"retry\s+in\s+([0-9]+(?:\.[0-9]+)?)s", message, re.IGNORECASE)
    if m:
        try:
            return int(float(m.group(1)))
        except Exception:
            return None

    m = re.search(r"retrydelay[^0-9]{0,30}([0-9]+)s", message, re.IGNORECASE)
    if m:
        try:
            return int(m.group(1))
        except Exception:
            return None

    return None


class EnrichmentService:
    """
    Service for executing enrichment tasks using Raven, Falcon, and AI Text generation
    Uses Exa for Raven, Tavily for Falcon. LLM providers are handled by pydantic-ai in Layer code.
    """
    
    def __init__(self):
        self.exa_client = None
        self.tavily_client = None
        self._initialized = False
        self._current_user_key = None  # Track current user's API key
        self._current_provider = None  # Track current provider
    
    async def _initialize_clients(self, user_api_key: str = None, ai_provider: str = None):
        """
        Initialize API clients from AWS Secrets Manager or user-provided keys
        
        Lambda containers are reused across requests, so we must reinitialize
        when a different user's API key is provided to avoid key leakage.
        
        This injects API keys into the global config object that raven_graph.py
        and ai_text_graph.py use for pydantic-ai model initialization.
        
        Args:
            user_api_key: Optional user-provided API key (already decrypted)
            ai_provider: Optional AI provider name (openai, gemini, anthropic)
        """
        
        # Check if we need to reinitialize due to different user API key
        key_changed = (
            user_api_key != self._current_user_key or 
            ai_provider != self._current_provider
        )
        
        if key_changed and (user_api_key or ai_provider):
            logger.info(
                f"API key or provider changed - forcing reinitialization "
                f"(previous: {self._current_provider}, new: {ai_provider})"
            )
            self._initialized = False
        
        if self._initialized:
            logger.debug("Using cached API client configuration")
            return
        
        try:
            logger.info("Initializing API clients")
            
            # Get system API keys from Secrets Manager
            api_keys = await get_api_keys()
            
            # If user provided their own API key, use it for the specified provider
            if user_api_key and ai_provider:
                logger.info(f"Using user-provided API key for {ai_provider}")
                # Override system key with user's key
                if ai_provider == 'openai':
                    api_keys['OPENAI_API_KEY'] = user_api_key
                elif ai_provider == 'gemini':
                    api_keys['GOOGLE_AI_API_KEY'] = user_api_key
                elif ai_provider == 'anthropic':
                    api_keys['ANTHROPIC_API_KEY'] = user_api_key
                elif ai_provider == 'deepseek':
                    api_keys['DEEPSEEK_API_KEY'] = user_api_key
                elif ai_provider == 'azure':
                    api_keys['AZURE_OPENAI_API_KEY'] = user_api_key
                elif ai_provider == 'openrouter':
                    api_keys['OPENROUTER_API_KEY'] = user_api_key
            
            # Inject API keys into the global config (used by raven_graph.py, falcon_graph.py, and ai_text_graph.py)
            logger.info("Injecting API keys into config for pydantic-ai")
            from config import config
            config.inject_api_keys(api_keys)
            
            # Initialize Exa client (always use system key for Exa)
            exa_api_key = api_keys.get('EXA_API_KEY')
            if exa_api_key:
                from exa_py import Exa
                self.exa_client = Exa(api_key=exa_api_key)
                logger.info("Exa client initialized successfully")
            else:
                logger.warning("EXA_API_KEY not found - Raven research will fail")
            
            # Initialize Tavily client (always use system key for Tavily)
            tavily_api_key = api_keys.get('TAVILY_API_KEY')
            if tavily_api_key:
                from tavily import AsyncTavilyClient
                self.tavily_client = AsyncTavilyClient(api_key=tavily_api_key)
                logger.info("Tavily client initialized successfully")
            else:
                logger.warning("TAVILY_API_KEY not found - Falcon research will fail")
            
            # Track current configuration for next request
            self._current_user_key = user_api_key
            self._current_provider = ai_provider
            self._initialized = True
            
            logger.info(
                f"Enrichment client initialization complete "
                f"(provider: {ai_provider or 'system'}, "
                f"user_key: {'yes' if user_api_key else 'no'})"
            )
            
        except Exception as e:
            logger.error(f"Failed to initialize enrichment clients: {e}")
            raise EnrichmentError(f"Client initialization failed: {str(e)}")
    
    async def execute_enrichment(
        self,
        task_type: str,
        payload: Dict[str, Any],
        ai_config: Dict[str, Any],
        task_id: str
    ) -> Dict[str, Any]:
        """
        Execute enrichment based on task type
        
        Args:
            task_type: Type of enrichment ('raven', 'aitext', 'enrichment')
            payload: Task payload with prompt and data
            ai_config: AI configuration with provider, models, and optional user API key
            task_id: Task identifier for logging
            
        Returns:
            Enrichment result with 'answer' and optional 'search_result'
        """
        
        # Extract AI config
        user_api_key = ai_config.get('userApiKey')
        ai_provider = ai_config.get('provider', 'gemini')
        use_byok = ai_config.get('useBYOK', False)
        
        # Log API key mode
        if use_byok and user_api_key:
            logger.info(f"BYOK mode: Using user's {ai_provider} API key for task {task_id}")
        elif use_byok and not user_api_key:
            logger.warning(f"BYOK mode enabled but no user API key available for {ai_provider} - falling back to system key")
        else:
            logger.info(f"System mode: Using system {ai_provider} API key for task {task_id}")
        
        # Initialize clients with user API key if provided (BYOK mode)
        await self._initialize_clients(user_api_key=user_api_key, ai_provider=ai_provider)
        
        # Override model configuration if specified
        from config import config
        if ai_config.get('defaultModel'):
            config.default_model = ai_config['defaultModel']
        if ai_config.get('fastModel'):
            config.fast_model = ai_config['fastModel']
        if ai_config.get('reasoningModel'):
            config.reasoning_model = ai_config['reasoningModel']
        if ai_provider:
            config.ai_provider = ai_provider
        
        # Set BYOK flag - this determines if we route through Azure or use direct APIs
        config.use_byok = use_byok
        logger.info(f"BYOK mode: {use_byok} - {'direct API' if use_byok else 'Azure AI Foundry'}")
        
        logger.info(f"Executing {task_type} enrichment for task {task_id} with provider: {ai_provider}")
        
        if task_type == 'raven':
            return await self._execute_raven_research(payload, task_id)
        elif task_type == 'falcon':
            return await self._execute_falcon_research(payload, task_id)
        elif task_type == 'falcon_v2':
            return await self._execute_falcon_v2_research(payload, task_id)
        elif task_type == 'aitext':
            return await self._execute_ai_text(payload, task_id)
        elif task_type == 'scrape_answer':
            return await self._execute_scrape_answer(payload, task_id)
        elif task_type == 'eagle':
            return await self._execute_eagle_research(payload, ai_config, task_id)
        elif task_type == 'hawk':
            return await self._execute_hawk_research(payload, ai_config, task_id)
        elif task_type == 'enrichment':
            return await self._execute_standard_enrichment(payload, task_id)
        else:
            raise EnrichmentError(f"Unknown task type: {task_type}")
    
    async def _execute_raven_research(
        self,
        payload: Dict[str, Any],
        task_id: str
    ) -> Dict[str, Any]:
        """
        Execute Raven research task (web research with sources)
        
        Note: LLM provider is managed by pydantic-ai config in raven_graph.py.
        We only need to pass the Exa client for web search.
        """
        
        if not self.exa_client:
            raise EnrichmentError("Exa client not initialized - cannot execute Raven research")
        
        try:
            # Import Raven implementation from Lambda Layer
            from backend.raven_graph import raven_research_with_graph
            
            resolved_prompt = payload.get('resolvedPrompt', '')
            template_variables = payload.get('templateVariables', {})
            
            logger.info(f"[RAVEN] Starting research for task {task_id}: {resolved_prompt[:100]}...")
            
            # Execute Raven research
            # Note: llm_provider parameter is ignored by raven_graph (uses pydantic-ai config)
            result = await raven_research_with_graph(
                prompt=resolved_prompt,
                template_variables=template_variables,
                exa_client=self.exa_client,
                llm_provider=None  # Not used by raven_graph
            )
            
            logger.info(f"[RAVEN] Research completed for task {task_id}")
            return result
            
        except Exception as e:
            if isinstance(e, RateLimitError):
                raise

            if _is_rate_limit_exception(e):
                raise RateLimitError(
                    provider=_guess_rate_limit_provider(e, 'exa'),
                    retry_after_seconds=_extract_retry_after_seconds(e),
                    message=str(e)
                )
            logger.error(f"[RAVEN] Research failed for task {task_id}: {e}")
            raise EnrichmentError(f"Raven research failed: {str(e)}")
    
    async def _execute_falcon_research(
        self,
        payload: Dict[str, Any],
        task_id: str
    ) -> Dict[str, Any]:
        """
        Execute Falcon research task (web research with Tavily + LLM)
        
        Note: Falcon uses Tavily search (system API key only) and LLM provider
        is managed by pydantic-ai config in falcon_graph.py.
        """
        
        if not self.tavily_client:
            raise EnrichmentError("Tavily client not initialized - cannot execute Falcon research")
        
        try:
            # Import Falcon implementation from Lambda Layer
            from backend.falcon_graph import falcon_research_with_graph
            
            resolved_prompt = payload.get('resolvedPrompt', '')
            template_variables = payload.get('templateVariables', {})
            
            logger.info(f"[FALCON] Starting research for task {task_id}: {resolved_prompt[:100]}...")
            
            # Execute Falcon research
            result = await falcon_research_with_graph(
                prompt=resolved_prompt,
                template_variables=template_variables,
                tavily_client=self.tavily_client,
                llm_provider=None  # Not used by falcon_graph
            )
            
            logger.info(f"[FALCON] Research completed for task {task_id}")
            return result
            
        except Exception as e:
            if isinstance(e, RateLimitError):
                raise

            if _is_rate_limit_exception(e):
                raise RateLimitError(
                    provider=_guess_rate_limit_provider(e, 'tavily'),
                    retry_after_seconds=_extract_retry_after_seconds(e),
                    message=str(e)
                )
            logger.error(f"[FALCON] Research failed for task {task_id}: {e}")
            raise EnrichmentError(f"Falcon research failed: {str(e)}")
    
    async def _execute_falcon_v2_research(
        self,
        payload: Dict[str, Any],
        task_id: str
    ) -> Dict[str, Any]:
        """
        Execute Falcon V2 research task (direct Tavily API without LLM)
        
        Note: Falcon V2 uses only Tavily's built-in answer generation.
        No LLM inference required - fastest research option.
        """
        
        if not self.tavily_client:
            raise EnrichmentError("Tavily client not initialized - cannot execute Falcon V2 research")
        
        try:
            # Import Falcon V2 implementation from Lambda Layer
            from backend.falcon_graph_v2 import falcon_research_v2
            
            resolved_prompt = payload.get('resolvedPrompt', '')
            template_variables = payload.get('templateVariables', {})
            
            logger.info(f"[FALCON V2] Starting direct Tavily research for task {task_id}: {resolved_prompt[:100]}...")
            
            # Execute Falcon V2 research (no LLM)
            result = await falcon_research_v2(
                prompt=resolved_prompt,
                template_variables=template_variables,
                tavily_client=self.tavily_client,
                llm_provider=None  # Not used by falcon_v2
            )
            
            logger.info(f"[FALCON V2] Research completed for task {task_id}")
            return result
            
        except Exception as e:
            if isinstance(e, RateLimitError):
                raise

            if _is_rate_limit_exception(e):
                raise RateLimitError(
                    provider=_guess_rate_limit_provider(e, 'tavily'),
                    retry_after_seconds=_extract_retry_after_seconds(e),
                    message=str(e)
                )
            logger.error(f"[FALCON V2] Research failed for task {task_id}: {e}")
            raise EnrichmentError(f"Falcon V2 research failed: {str(e)}")
    
    async def _execute_ai_text(
        self,
        payload: Dict[str, Any],
        task_id: str
    ) -> Dict[str, Any]:
        """
        Execute AI Text generation task (no web search, just LLM)
        
        Note: LLM provider is managed by pydantic-ai config in ai_text_graph.py.
        """
        
        try:
            # Import AI Text implementation from Lambda Layer
            from backend.ai_text_graph import ai_text_with_graph
            
            resolved_prompt = payload.get('resolvedPrompt', '')
            template_variables = payload.get('templateVariables', {})
            
            logger.info(f"[AI TEXT] Starting generation for task {task_id}: {resolved_prompt[:100]}...")
            
            # Execute AI Text generation
            # Note: llm_provider parameter is ignored by ai_text_graph (uses pydantic-ai config)
            result = await ai_text_with_graph(
                prompt=resolved_prompt,
                template_variables=template_variables,
                llm_provider=None  # Not used by ai_text_graph
            )

            answer = result.get('answer') if isinstance(result, dict) else None
            if isinstance(answer, str) and answer.lower().startswith('text generation failed:'):
                exc = Exception(answer)
                if _is_rate_limit_exception(exc):
                    from config import config
                    provider = getattr(config, 'ai_provider', None)
                    raise RateLimitError(
                        provider=_guess_rate_limit_provider(exc, provider),
                        retry_after_seconds=_extract_retry_after_seconds_from_message(answer),
                        message=answer
                    )
            
            logger.info(f"[AI TEXT] Generation completed for task {task_id}")
            return result
            
        except Exception as e:
            if isinstance(e, RateLimitError):
                raise

            if _is_rate_limit_exception(e):
                from config import config
                provider = getattr(config, 'ai_provider', None)
                raise RateLimitError(
                    provider=_guess_rate_limit_provider(e, provider),
                    retry_after_seconds=_extract_retry_after_seconds(e),
                    message=str(e)
                )
            logger.error(f"[AI TEXT] Generation failed for task {task_id}: {e}")
            raise EnrichmentError(f"AI Text generation failed: {str(e)}")

    async def _execute_scrape_answer(
        self,
        payload: Dict[str, Any],
        task_id: str
    ) -> Dict[str, Any]:
        """
        Execute Scrape & Answer task (Crawl4AI scraping only + LLM answer, no search).
        """

        # Get configuration from Lambda Layer (injected from AWS Secrets Manager)
        from config import config
        crawl4ai_base_url = getattr(config, 'crawl4ai_base_url', None) or 'http://localhost:11235'

        # Reuse the Crawl4AI LLM config helper (even if graph chooses not to use it)
        crawl4ai_llm_config = config.get_crawl4ai_llm_config("fast")

        try:
            from backend.scrape_answer_graph import scrape_answer_with_graph

            resolved_prompt = payload.get('resolvedPrompt', '')
            template_variables = payload.get('templateVariables', {})

            logger.info(f"[SCRAPE ANSWER] Starting scrape & answer for task {task_id}: {resolved_prompt[:100]}...")

            result = await scrape_answer_with_graph(
                prompt=resolved_prompt,
                template_variables=template_variables,
                crawl4ai_base_url=crawl4ai_base_url,
                llm_provider=crawl4ai_llm_config.get('provider'),
                llm_model=crawl4ai_llm_config.get('model'),
                llm_api_token=crawl4ai_llm_config.get('api_token'),
                llm_base_url=crawl4ai_llm_config.get('base_url'),
            )

            logger.info(f"[SCRAPE ANSWER] Completed for task {task_id}")
            return result

        except Exception as e:
            if isinstance(e, RateLimitError):
                raise

            if _is_rate_limit_exception(e):
                from config import config
                provider = getattr(config, 'ai_provider', None)
                raise RateLimitError(
                    provider=_guess_rate_limit_provider(e, provider),
                    retry_after_seconds=_extract_retry_after_seconds(e),
                    message=str(e)
                )
            logger.error(f"[SCRAPE ANSWER] Failed for task {task_id}: {e}")
            raise EnrichmentError(f"Scrape & Answer failed: {str(e)}")
    
    async def _execute_eagle_research(
        self,
        payload: Dict[str, Any],
        ai_config: Dict[str, Any],
        task_id: str
    ) -> Dict[str, Any]:
        """
        Execute Eagle research task (Brave Search + Crawl4AI)
        
        Eagle uses the user's Brave Search API key and Crawl4AI for web scraping.
        LLM provider for Crawl4AI extraction is configured via config.get_crawl4ai_llm_config().
        """
        
        # Get Brave API key from ai_config (always user's key)
        brave_api_key = ai_config.get('userBraveApiKey')
        if not brave_api_key:
            raise EnrichmentError("Brave Search API key not provided - cannot execute Eagle research")

        # Get configuration from Lambda Layer (injected from AWS Secrets Manager)
        from config import config
        crawl4ai_base_url = getattr(config, 'crawl4ai_base_url', None) or 'http://localhost:11235'

        # Get LLM config for Crawl4AI extraction (uses fast model)
        crawl4ai_llm_config = config.get_crawl4ai_llm_config("fast")
        
        try:
            # Import Eagle implementation from Lambda Layer
            from backend.eagle_graph import eagle_research
            
            resolved_prompt = payload.get('resolvedPrompt', '')
            template_variables = payload.get('templateVariables', {})
            
            logger.info(f"[EAGLE] Starting research for task {task_id}: {resolved_prompt[:100]}...")
            logger.info(f"[EAGLE] Crawl4AI LLM config: provider={crawl4ai_llm_config.get('provider')}, model={crawl4ai_llm_config.get('model')}")
            
            # Execute Eagle research with LLM config for Crawl4AI extraction
            result = await eagle_research(
                prompt=resolved_prompt,
                template_variables=template_variables,
                brave_api_key=brave_api_key,
                crawl4ai_base_url=crawl4ai_base_url,
                llm_provider=crawl4ai_llm_config.get('provider'),
                llm_model=crawl4ai_llm_config.get('model'),
                llm_api_token=crawl4ai_llm_config.get('api_token'),
                llm_base_url=crawl4ai_llm_config.get('base_url'),
            )
            
            logger.info(f"[EAGLE] Research completed for task {task_id}")
            return result
            
        except Exception as e:
            if isinstance(e, RateLimitError):
                raise

            if _is_rate_limit_exception(e):
                provider = _guess_rate_limit_provider(e, None)
                if provider == 'unknown':
                    from config import config
                    provider = getattr(config, 'ai_provider', None) or provider
                raise RateLimitError(
                    provider=provider,
                    retry_after_seconds=_extract_retry_after_seconds(e),
                    message=str(e)
                )
            logger.error(f"[EAGLE] Research failed for task {task_id}: {e}")
            raise EnrichmentError(f"Eagle research failed: {str(e)}")

    async def _execute_hawk_research(
        self,
        payload: Dict[str, Any],
        ai_config: Dict[str, Any],
        task_id: str
    ) -> Dict[str, Any]:
        """
        Execute Hawk research task (Tavily search + extract)

        Hawk uses the user's Tavily API key for web search and URL extraction.
        LLM provider is managed by pydantic-ai config in hawk_graph.py.
        """

        # Get Tavily API key from ai_config (always user's key)
        tavily_api_key = ai_config.get('userTavilyApiKey')
        if not tavily_api_key:
            raise EnrichmentError("Tavily API key not provided - cannot execute Hawk research")

        try:
            # Create Tavily client with the user's API key
            from tavily import AsyncTavilyClient
            user_tavily_client = AsyncTavilyClient(api_key=tavily_api_key)

            # Import Hawk implementation from Lambda Layer
            from backend.hawk_graph import hawk_research

            resolved_prompt = payload.get('resolvedPrompt', '')
            template_variables = payload.get('templateVariables', {})

            logger.info(f"[HAWK] Starting research for task {task_id}: {resolved_prompt[:100]}...")

            # Execute Hawk research with user's Tavily client
            result = await hawk_research(
                prompt=resolved_prompt,
                template_variables=template_variables,
                tavily_client=user_tavily_client,
            )

            logger.info(f"[HAWK] Research completed for task {task_id}")
            return result

        except Exception as e:
            if isinstance(e, RateLimitError):
                raise

            if _is_rate_limit_exception(e):
                provider = _guess_rate_limit_provider(e, 'tavily')
                if provider == 'unknown':
                    from config import config
                    provider = getattr(config, 'ai_provider', None) or provider
                raise RateLimitError(
                    provider=provider,
                    retry_after_seconds=_extract_retry_after_seconds(e),
                    message=str(e)
                )
            logger.error(f"[HAWK] Research failed for task {task_id}: {e}")
            raise EnrichmentError(f"Hawk research failed: {str(e)}")

    async def _execute_standard_enrichment(
        self,
        payload: Dict[str, Any],
        task_id: str
    ) -> Dict[str, Any]:
        """
        Execute standard enrichment task (legacy format)
        """
        
        # This would be the old enrichment logic if needed
        # For now, treat it as AI Text
        logger.info(f"[ENRICHMENT] Executing standard enrichment as AI Text for task {task_id}")
        return await self._execute_ai_text(payload, task_id)

