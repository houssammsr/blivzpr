"""
Configuration management for Lambda Layer - AWS Secrets Manager compatible
This version is designed for AWS Lambda and loads API keys from Secrets Manager
"""

import os
import logging
from typing import Optional, Literal, Dict, Any
from pydantic_settings import BaseSettings
from pydantic import Field

logger = logging.getLogger(__name__)

# AI Provider types
# deepseek and xai are routed through Azure AI Foundry (non-BYOK only)
AIProvider = Literal["openai", "openrouter", "google", "anthropic", "chutes", "azure", "deepseek", "xai"]

class AgentConfig(BaseSettings):
    """
    Configuration settings for Lambda Layer.
    
    IMPORTANT: In Lambda, API keys are loaded from AWS Secrets Manager,
    not from environment variables. They are injected after initialization.
    """
    
    # API Configuration - All optional with empty defaults for Lambda
    # These will be populated from Secrets Manager by enrichment_service.py
    exa_api_key: str = Field(default="", env="EXA_API_KEY")
    anthropic_api_key: str = Field(default="", env="ANTHROPIC_API_KEY")
    openai_api_key: str = Field(default="", env="OPENAI_API_KEY")
    google_ai_api_key: str = Field(default="", env="GOOGLE_AI_API_KEY")
    openrouter_api_key: str = Field(default="", env="OPENROUTER_API_KEY")
    chutes_api_key: str = Field(default="", env="CHUTES_API_KEY")
    deepseek_api_key: str = Field(default="", env="DEEPSEEK_API_KEY")
    
    # Azure AI Foundry Configuration
    azure_openai_api_key: str = Field(default="", env="AZURE_OPENAI_API_KEY")
    azure_openai_endpoint: str = Field(default="", env="AZURE_OPENAI_ENDPOINT")
    azure_openai_api_version: str = Field(default="2024-02-01", env="AZURE_OPENAI_API_VERSION")

    # AI Provider & Model Configuration
    # These come from Lambda environment variables (set in template.yaml Globals)
    ai_provider: AIProvider = Field(default="openai", env="AI_PROVIDER")
    
    # BYOK flag - when False, route OpenAI/Anthropic through Azure AI Foundry
    use_byok: bool = Field(default=False)
    
    # Model configurations - defaults for Lambda (Azure deployment names)
    # GPT-5.1/5 series: gpt-5.1, gpt-5, gpt-5-mini, gpt-5-nano, gpt-5-pro
    # GPT-4.1 series: gpt-4.1, gpt-4.1-mini, gpt-4.1-nano
    default_model: str = Field(default="gpt-5", env="DEFAULT_AI_MODEL")
    fast_model: str = Field(default="gpt-5-nano", env="FAST_AI_MODEL")
    reasoning_model: str = Field(default="gpt-5.1", env="REASONING_AI_MODEL")
    
    # OpenRouter specific settings
    openrouter_site_url: str = Field(default="", env="OPENROUTER_SITE_URL") 
    openrouter_site_name: str = Field(default="", env="OPENROUTER_SITE_NAME")
    
    # Chutes specific settings
    chutes_base_url: str = Field(default="", env="CHUTES_BASE_URL")

    deepseek_base_url: str = Field(default="https://api.deepseek.com/v1", env="DEEPSEEK_BASE_URL")

    # Crawl4AI Configuration
    # NOTE: In Lambda, this is expected to be injected from Secrets Manager.
    crawl4ai_base_url: str = Field(default="http://localhost:11235")

    crawl4ai_proxy_url: str = Field(default="", env="CRAWL4AI_PROXY_URL")
    crawl4ai_always_proxy_domains: str = Field(default="", env="CRAWL4AI_ALWAYS_PROXY_DOMAINS")
    
    # Logging Configuration
    log_level: str = Field(default="INFO", env="LOG_LEVEL")
    
    # Agent Behavior Configuration
    max_parallel_searches: int = Field(default=3, env="MAX_PARALLEL_SEARCHES")
    search_timeout_seconds: int = Field(default=30, env="SEARCH_TIMEOUT_SECONDS")
    max_results_per_search: int = Field(default=50, env="MAX_RESULTS_PER_SEARCH")
    
    def inject_api_keys(self, secrets_dict: dict):
        """
        Inject API keys from AWS Secrets Manager.
        Called by enrichment_service.py after fetching secrets.
        
        Args:
            secrets_dict: Dictionary from AWS Secrets Manager containing API keys
        """
        logger.info("Injecting API keys from Secrets Manager")
        
        # Map Secrets Manager keys to config attributes
        key_mapping = {
            'EXA_API_KEY': 'exa_api_key',
            'OPENAI_API_KEY': 'openai_api_key',
            'GOOGLE_AI_API_KEY': 'google_ai_api_key',
            'GOOGLE_API_KEY': 'google_ai_api_key',
            'ANTHROPIC_API_KEY': 'anthropic_api_key',
            'OPENROUTER_API_KEY': 'openrouter_api_key',
            'CHUTES_API_KEY': 'chutes_api_key',
            'DEEPSEEK_API_KEY': 'deepseek_api_key',
            'CRAWL4AI_BASE_URL': 'crawl4ai_base_url',
            'CRAWL4AI_PROXY_URL': 'crawl4ai_proxy_url',
            'CRAWL4AI_ALWAYS_PROXY_DOMAINS': 'crawl4ai_always_proxy_domains',
            # Azure AI Foundry
            'AZURE_OPENAI_API_KEY': 'azure_openai_api_key',
            'AZURE_OPENAI_ENDPOINT': 'azure_openai_endpoint',
            'AZURE_OPENAI_API_VERSION': 'azure_openai_api_version',
        }
        
        for secret_key, config_attr in key_mapping.items():
            if secret_key in secrets_dict and secrets_dict[secret_key]:
                setattr(self, config_attr, secrets_dict[secret_key])
                logger.info(f"Injected {secret_key}")
        
        logger.info("API key injection complete")
    
    def inject_user_api_key(self, provider: str, api_key: str):
        """
        Inject a user-provided API key for a specific provider.
        This overrides the system API key for that provider.
        
        Args:
            provider: Provider name (openai, gemini, anthropic)
            api_key: Decrypted user API key
        """
        logger.info(f"Injecting user API key for provider: {provider}")
        
        if provider == 'openai':
            self.openai_api_key = api_key
            os.environ['OPENAI_API_KEY'] = api_key
        elif provider == 'gemini':
            self.google_ai_api_key = api_key
            os.environ['GOOGLE_API_KEY'] = api_key
            os.environ['GOOGLE_AI_API_KEY'] = api_key
        elif provider == 'anthropic':
            self.anthropic_api_key = api_key
            os.environ['ANTHROPIC_API_KEY'] = api_key
        elif provider == 'deepseek':
            self.deepseek_api_key = api_key
            os.environ['DEEPSEEK_API_KEY'] = api_key
        elif provider == 'azure':
            self.azure_openai_api_key = api_key
            os.environ['AZURE_OPENAI_API_KEY'] = api_key
        elif provider == 'openrouter':
            self.openrouter_api_key = api_key
            os.environ['OPENROUTER_API_KEY'] = api_key
        else:
            logger.warning(f"Unknown provider for user API key: {provider}")
    
    def set_user_models(self, default_model: str = None, fast_model: str = None, reasoning_model: str = None):
        """
        Override model configuration with user-specified models.
        
        Args:
            default_model: User's preferred default model
            fast_model: User's preferred fast model
            reasoning_model: User's preferred reasoning model
        """
        logger.info("Setting user model preferences")
        
        if default_model:
            self.default_model = default_model
            logger.info(f"Set default model: {default_model}")
        if fast_model:
            self.fast_model = fast_model
            logger.info(f"Set fast model: {fast_model}")
        if reasoning_model:
            self.reasoning_model = reasoning_model
            logger.info(f"Set reasoning model: {reasoning_model}")
        
    def get_model_string(self, model_type: str = "default") -> str:
        """
        Get the properly formatted model string based on provider and model type.
        
        Args:
            model_type: "default", "fast", or "reasoning"
            
        Returns:
            Formatted model string for the current AI provider
        """
        # Get base model name
        if model_type == "fast":
            base_model = self.fast_model
        elif model_type == "reasoning": 
            base_model = self.reasoning_model
        else:
            base_model = self.default_model
            
        # Return formatted model string based on provider
        if self.ai_provider == "openrouter":
            return base_model
        elif self.ai_provider == "google":
            return base_model
        elif self.ai_provider == "openai":
            return base_model
        elif self.ai_provider == "anthropic":
            return base_model
        elif self.ai_provider == "chutes":
            return base_model
        else:
            return base_model
    
    def _create_model_from_overrides(
        self,
        llm_provider: str,
        llm_model: str,
        llm_api_token: str,
        llm_base_url: Optional[str] = None,
    ):
        """
        Create a PydanticAI model from explicit provider/model/token overrides.
        Used for dynamic per-request model creation (e.g. BYOK, runtime config).
        """
        from pydantic_ai.models.openai import OpenAIModel

        provider = llm_provider.lower()
        logger.info(f"Creating model from overrides: provider={provider}, model={llm_model}")

        if provider in ("openai",):
            from pydantic_ai.providers.openai import OpenAIProvider

            provider_kwargs = {"api_key": llm_api_token}
            if llm_base_url:
                provider_kwargs["base_url"] = llm_base_url
            return OpenAIModel(llm_model, provider=OpenAIProvider(**provider_kwargs))

        elif provider in ("anthropic",):
            os.environ['ANTHROPIC_API_KEY'] = llm_api_token
            return f"anthropic:{llm_model}"

        elif provider in ("google", "gemini"):
            os.environ['GOOGLE_API_KEY'] = llm_api_token
            os.environ['GOOGLE_AI_API_KEY'] = llm_api_token
            return f"google-gla:{llm_model}"

        elif provider in ("azure",):
            from pydantic_ai.providers.azure import AzureProvider

            return OpenAIModel(
                llm_model,
                provider=AzureProvider(
                    azure_endpoint=llm_base_url or self.azure_openai_endpoint,
                    api_version=self.azure_openai_api_version,
                    api_key=llm_api_token,
                )
            )

        elif provider in ("openrouter",):
            from pydantic_ai.providers.openrouter import OpenRouterProvider

            model_name = llm_model.replace(":free", "") if llm_model.endswith(":free") else llm_model
            return OpenAIModel(model_name, provider=OpenRouterProvider(api_key=llm_api_token))

        elif provider in ("deepseek",):
            from pydantic_ai.providers.openai import OpenAIProvider

            return OpenAIModel(
                llm_model,
                provider=OpenAIProvider(
                    base_url=llm_base_url or "https://api.deepseek.com/v1",
                    api_key=llm_api_token,
                )
            )

        elif provider in ("groq",):
            from pydantic_ai.providers.openai import OpenAIProvider

            return OpenAIModel(
                llm_model,
                provider=OpenAIProvider(
                    base_url=llm_base_url or "https://api.groq.com/openai/v1",
                    api_key=llm_api_token,
                )
            )

        else:
            # Fallback: treat as OpenAI-compatible
            from pydantic_ai.providers.openai import OpenAIProvider

            provider_kwargs = {"api_key": llm_api_token}
            if llm_base_url:
                provider_kwargs["base_url"] = llm_base_url
            return OpenAIModel(llm_model, provider=OpenAIProvider(**provider_kwargs))

    def get_pydantic_ai_model(
        self,
        model_type: str = "default",
        llm_provider: Optional[str] = None,
        llm_model: Optional[str] = None,
        llm_api_token: Optional[str] = None,
        llm_base_url: Optional[str] = None,
    ):
        """
        Get the properly configured model for PydanticAI Agent initialization.

        Args:
            model_type: "default", "fast", or "reasoning"
            llm_provider: Optional override provider (e.g. "openai", "anthropic", "gemini", "azure")
            llm_model: Optional override model name
            llm_api_token: Optional override API token
            llm_base_url: Optional override base URL

        Returns:
            Configured model instance for PydanticAI
        """
        # If explicit LLM overrides are provided, use them directly
        if llm_provider and llm_model and llm_api_token:
            return self._create_model_from_overrides(
                llm_provider, llm_model, llm_api_token, llm_base_url
            )

        if self.ai_provider == "openrouter":
            from pydantic_ai.models.openai import OpenAIModel
            from pydantic_ai.providers.openrouter import OpenRouterProvider
            
            # Get base model name and remove :free suffix
            if model_type == "fast":
                base_model = self.fast_model
            elif model_type == "reasoning": 
                base_model = self.reasoning_model
            else:
                base_model = self.default_model
            
            # Remove :free suffix for OpenRouter compatibility
            if base_model.endswith(":free"):
                base_model = base_model[:-5]
            
            if not self.openrouter_api_key:
                logger.warning("OpenRouter API key not set!")
                
            return OpenAIModel(
                base_model,
                provider=OpenRouterProvider(api_key=self.openrouter_api_key)
            )
            
        elif self.ai_provider == "chutes":
            from pydantic_ai.models.openai import OpenAIModel
            from pydantic_ai.providers.openai import OpenAIProvider
            
            # Get base model name
            if model_type == "fast":
                base_model = self.fast_model
            elif model_type == "reasoning": 
                base_model = self.reasoning_model
            else:
                base_model = self.default_model
            
            if not self.chutes_api_key:
                logger.warning("Chutes API key not set!")
                
            return OpenAIModel(
                base_model,
                provider=OpenAIProvider(
                    base_url=self.chutes_base_url,
                    api_key=self.chutes_api_key
                )
            )
            
        elif self.ai_provider in ("google", "gemini"):
            # Google Gemini - use direct model string
            # Pydantic AI will use GOOGLE_AI_API_KEY from environment or config
            if not self.google_ai_api_key:
                logger.warning("Google AI API key not set!")
            
            # Set environment variable for pydantic-ai to use
            os.environ['GOOGLE_API_KEY'] = self.google_ai_api_key
            os.environ['GOOGLE_AI_API_KEY'] = self.google_ai_api_key
            
            return self.get_model_string(model_type)
            
        elif self.ai_provider == "openai":
            # OpenAI models - route through Azure if not BYOK
            if not self.use_byok:
                # System key mode: Use Azure AI Foundry
                from pydantic_ai.models.openai import OpenAIModel
                from pydantic_ai.providers.azure import AzureProvider
                
                if model_type == "fast":
                    base_model = self.fast_model
                elif model_type == "reasoning": 
                    base_model = self.reasoning_model
                else:
                    base_model = self.default_model
                
                if not self.azure_openai_api_key:
                    logger.warning("Azure OpenAI API key not set!")
                if not self.azure_openai_endpoint:
                    logger.warning("Azure OpenAI endpoint not set!")
                
                logger.info(f"Routing OpenAI through Azure: {base_model}")
                
                return OpenAIModel(
                    base_model,
                    provider=AzureProvider(
                        azure_endpoint=self.azure_openai_endpoint,
                        api_version=self.azure_openai_api_version,
                        api_key=self.azure_openai_api_key,
                    )
                )
            else:
                # BYOK mode: Use direct OpenAI API
                if not self.openai_api_key:
                    logger.warning("OpenAI API key not set!")
                
                os.environ['OPENAI_API_KEY'] = self.openai_api_key
                logger.info(f"Using direct OpenAI API (BYOK)")
                
                return self.get_model_string(model_type)
            
        elif self.ai_provider == "anthropic":
            # Anthropic models - route through Azure if not BYOK
            if not self.use_byok:
                # System key mode: Use Azure AI Foundry (Claude models deployed on Azure)
                from pydantic_ai.models.openai import OpenAIModel
                from pydantic_ai.providers.azure import AzureProvider
                
                if model_type == "fast":
                    base_model = self.fast_model
                elif model_type == "reasoning": 
                    base_model = self.reasoning_model
                else:
                    base_model = self.default_model
                
                if not self.azure_openai_api_key:
                    logger.warning("Azure OpenAI API key not set!")
                if not self.azure_openai_endpoint:
                    logger.warning("Azure OpenAI endpoint not set!")
                
                logger.info(f"Routing Anthropic through Azure: {base_model}")
                
                return OpenAIModel(
                    base_model,
                    provider=AzureProvider(
                        azure_endpoint=self.azure_openai_endpoint,
                        api_version=self.azure_openai_api_version,
                        api_key=self.azure_openai_api_key,
                    )
                )
            else:
                # BYOK mode: Use direct Anthropic API
                if not self.anthropic_api_key:
                    logger.warning("Anthropic API key not set!")
                
                os.environ['ANTHROPIC_API_KEY'] = self.anthropic_api_key
                logger.info(f"Using direct Anthropic API (BYOK)")
                
                return self.get_model_string(model_type)
            
        elif self.ai_provider == "deepseek":
            from pydantic_ai.models.openai import OpenAIModel

            if model_type == "fast":
                base_model = self.fast_model
            elif model_type == "reasoning": 
                base_model = self.reasoning_model
            else:
                base_model = self.default_model

            if not self.use_byok:
                # System key mode: DeepSeek deployed on Azure AI Foundry
                from pydantic_ai.providers.azure import AzureProvider

                if not self.azure_openai_api_key:
                    logger.warning("Azure OpenAI API key not set!")
                if not self.azure_openai_endpoint:
                    logger.warning("Azure OpenAI endpoint not set!")

                logger.info(f"Routing DeepSeek through Azure: {base_model}")

                return OpenAIModel(
                    base_model,
                    provider=AzureProvider(
                        azure_endpoint=self.azure_openai_endpoint,
                        api_version=self.azure_openai_api_version,
                        api_key=self.azure_openai_api_key,
                    )
                )

            # BYOK mode: DeepSeek direct (OpenAI-compatible)
            from pydantic_ai.providers.openai import OpenAIProvider

            if not self.deepseek_api_key:
                logger.warning("DeepSeek API key not set!")

            logger.info("Using direct DeepSeek API (BYOK)")

            return OpenAIModel(
                base_model,
                provider=OpenAIProvider(
                    base_url=self.deepseek_base_url,
                    api_key=self.deepseek_api_key,
                )
            )
            
        elif self.ai_provider == "xai":
            # xAI Grok models - always route through Azure AI Foundry
            from pydantic_ai.models.openai import OpenAIModel
            from pydantic_ai.providers.azure import AzureProvider
            
            if model_type == "fast":
                base_model = self.fast_model
            elif model_type == "reasoning": 
                base_model = self.reasoning_model
            else:
                base_model = self.default_model
            
            if not self.azure_openai_api_key:
                logger.warning("Azure OpenAI API key not set!")
            if not self.azure_openai_endpoint:
                logger.warning("Azure OpenAI endpoint not set!")
            
            logger.info(f"Routing xAI Grok through Azure: {base_model}")
            
            return OpenAIModel(
                base_model,
                provider=AzureProvider(
                    azure_endpoint=self.azure_openai_endpoint,
                    api_version=self.azure_openai_api_version,
                    api_key=self.azure_openai_api_key,
                )
            )
            
        elif self.ai_provider == "azure":
            # Azure AI Foundry - use AzureProvider with OpenAIModel
            from pydantic_ai.models.openai import OpenAIModel
            from pydantic_ai.providers.azure import AzureProvider
            
            # Get base model name (deployment name in Azure)
            if model_type == "fast":
                base_model = self.fast_model
            elif model_type == "reasoning": 
                base_model = self.reasoning_model
            else:
                base_model = self.default_model
            
            if not self.azure_openai_api_key:
                logger.warning("Azure OpenAI API key not set!")
            if not self.azure_openai_endpoint:
                logger.warning("Azure OpenAI endpoint not set!")
            
            logger.info(f"Creating Azure AI Foundry model: {base_model} at {self.azure_openai_endpoint}")
            
            return OpenAIModel(
                base_model,
                provider=AzureProvider(
                    azure_endpoint=self.azure_openai_endpoint,
                    api_version=self.azure_openai_api_version,
                    api_key=self.azure_openai_api_key,
                )
            )
            
        else:
            # Fallback to model string
            return self.get_model_string(model_type)

    @property
    def model_config_for_pydantic_ai(self) -> str | dict:
        """
        Get the model configuration for PydanticAI Agent initialization.
        
        Returns:
            Model string or dict with provider configuration for PydanticAI
        """
        if self.ai_provider == "openrouter":
            return {
                "provider": "openai",
                "base_url": "https://openrouter.ai/api/v1",
                "api_key": self.openrouter_api_key,
                "model": self.default_model,
                "extra_headers": {
                    "HTTP-Referer": self.openrouter_site_url,
                    "X-Title": self.openrouter_site_name
                } if self.openrouter_site_url else {}
            }
        elif self.ai_provider == "chutes":
            return {
                "provider": "openai",
                "base_url": self.chutes_base_url,
                "api_key": self.chutes_api_key,
                "model": self.default_model
            }
        else:
            return self.get_model_string("default")
    
    def get_crawl4ai_llm_config(self, model_type: str = "fast") -> Dict[str, Any]:
        """
        Get the LLM configuration for Crawl4AI extraction.
        
        Crawl4AI uses litellm-style provider strings (e.g., "openai/gpt-4o", "gemini/gemini-2.0-flash").
        For Azure routing, we need to pass base_url and use azure/ prefix.
        
        Args:
            model_type: "default", "fast", or "reasoning"
            
        Returns:
            Dict with keys: provider, model, api_token, base_url (optional)
        """
        # Get the model name
        if model_type == "fast":
            model = self.fast_model
        elif model_type == "reasoning":
            model = self.reasoning_model
        else:
            model = self.default_model
        
        if self.ai_provider in ("google", "gemini"):
            return {
                "provider": "gemini",
                "model": model,
                "api_token": self.google_ai_api_key,
                "base_url": None,
            }
        
        elif self.ai_provider == "openai":
            if not self.use_byok:
                # Route through Azure
                return {
                    "provider": "azure",
                    "model": model,
                    "api_token": self.azure_openai_api_key,
                    "base_url": self.azure_openai_endpoint,
                }
            else:
                # Direct OpenAI
                return {
                    "provider": "openai",
                    "model": model,
                    "api_token": self.openai_api_key,
                    "base_url": None,
                }
        
        elif self.ai_provider == "anthropic":
            if not self.use_byok:
                # Route through Azure
                return {
                    "provider": "azure",
                    "model": model,
                    "api_token": self.azure_openai_api_key,
                    "base_url": self.azure_openai_endpoint,
                }
            else:
                # Direct Anthropic
                return {
                    "provider": "anthropic",
                    "model": model,
                    "api_token": self.anthropic_api_key,
                    "base_url": None,
                }
        
        elif self.ai_provider == "deepseek":
            if not self.use_byok:
                return {
                    "provider": "azure",
                    "model": model,
                    "api_token": self.azure_openai_api_key,
                    "base_url": self.azure_openai_endpoint,
                }

            return {
                "provider": "openai",
                "model": model,
                "api_token": self.deepseek_api_key,
                "base_url": self.deepseek_base_url,
            }

        elif self.ai_provider == "xai":
            # Always route through Azure
            return {
                "provider": "azure",
                "model": model,
                "api_token": self.azure_openai_api_key,
                "base_url": self.azure_openai_endpoint,
            }
        
        elif self.ai_provider == "openrouter":
            return {
                "provider": "openrouter",
                "model": model.replace(":free", ""),  # Remove :free suffix
                "api_token": self.openrouter_api_key,
                "base_url": "https://openrouter.ai/api/v1",
            }
        
        elif self.ai_provider == "chutes":
            return {
                "provider": "openai",  # Chutes uses OpenAI-compatible API
                "model": model,
                "api_token": self.chutes_api_key,
                "base_url": self.chutes_base_url,
            }
        
        else:
            # Fallback to Gemini
            return {
                "provider": "gemini",
                "model": model,
                "api_token": self.google_ai_api_key,
                "base_url": None,
            }
    
    class Config:
        env_file = ".env"
        case_sensitive = False
        extra = "ignore"


# Global configuration instance
config = AgentConfig()
