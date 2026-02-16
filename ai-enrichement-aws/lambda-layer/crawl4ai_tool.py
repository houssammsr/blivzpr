import os
import logging
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse


logger = logging.getLogger(__name__)


class Crawl4AIToolError(Exception):
    pass


def _url_domain(url: str) -> str:
    try:
        host = (urlparse(url).hostname or "").lower()
    except Exception:
        return ""
    if host.startswith("www."):
        host = host[4:]
    return host


def _get_base_url(base_url: Optional[str]) -> str:
    value = (base_url or os.getenv("CRAWL4AI_BASE_URL") or "").strip()
    if not value:
        raise Crawl4AIToolError("CRAWL4AI_BASE_URL is not set")

    value = value.rstrip("/")
    if value.endswith("/crawl"):
        value = value[:-6]
    if not (value.startswith("http://") or value.startswith("https://")):
        value = f"http://{value}"
    return value


def _build_llm_provider(provider: Optional[str], model: Optional[str]) -> Optional[str]:
    if provider and "/" in provider:
        return provider

    if model and "/" in model:
        return model

    if not provider:
        return None
    if not model:
        return None

    normalized_provider = provider.strip().lower()
    if normalized_provider in ("google", "gemini"):
        normalized_provider = "gemini"

    return f"{normalized_provider}/{model}"


def _requires_temperature_one(provider_string: Optional[str]) -> bool:
    if not provider_string:
        return False
    _, _, model = provider_string.partition("/")
    model = (model or provider_string).lower()
    return model.startswith("gpt-5") and not model.startswith("gpt-5.1")


def _normalize_results(raw: Any) -> List[Dict[str, Any]]:
    if raw is None:
        return []

    if isinstance(raw, dict) and "results" in raw and isinstance(raw["results"], list):
        items = raw["results"]
    elif isinstance(raw, list):
        items = raw
    else:
        try:
            items = list(raw)
        except TypeError:
            items = [raw]

    normalized: List[Dict[str, Any]] = []
    for item in items:
        if isinstance(item, dict):
            normalized.append(item)
            continue

        model_dump = getattr(item, "model_dump", None)
        if callable(model_dump):
            normalized.append(model_dump())
            continue

        entry: Dict[str, Any] = {}
        for key in (
            "url",
            "success",
            "status_code",
            "markdown",
            "html",
            "cleaned_html",
            "extracted_content",
            "error_message",
            "media",
            "links",
            "metadata",
            "screenshot",
        ):
            if hasattr(item, key):
                entry[key] = getattr(item, key)
        normalized.append(entry)

    return normalized


def _result_text_content(result: Dict[str, Any]) -> str:
    extracted_raw = result.get("extracted_content")
    if isinstance(extracted_raw, str) and extracted_raw.strip():
        return extracted_raw.strip()

    markdown_value = result.get("markdown")
    if isinstance(markdown_value, dict):
        raw_md = markdown_value.get("raw_markdown")
        return raw_md.strip() if isinstance(raw_md, str) else ""
    if isinstance(markdown_value, str):
        return markdown_value.strip()
    return ""


def _safe_proxy_server(proxy_config: Optional[Any]) -> str:
    if proxy_config is None:
        return ""
    if isinstance(proxy_config, dict):
        server = str(proxy_config.get("server") or "")
    else:
        server = str(proxy_config)
    server = server.strip()
    if not server:
        return ""
    try:
        parsed = urlparse(server)
        if parsed.scheme and parsed.hostname and parsed.port:
            return f"{parsed.scheme}://{parsed.hostname}:{parsed.port}"
    except Exception:
        pass
    return server


def _format_exception(exc: BaseException) -> str:
    name = type(exc).__name__
    message = str(exc).strip()
    return f"{name}: {message}" if message else name


def _log_crawl_start(
    *,
    resolved_base_url: str,
    urls: List[str],
    timeout_seconds: float,
    stream: bool,
    deep_crawl: bool,
    deep_crawl_strategy: Optional[str],
    deep_crawl_max_depth: Optional[int],
    deep_crawl_max_pages: Optional[int],
    deep_crawl_keywords: Optional[List[str]],
    proxy_config: Optional[Any],
) -> None:
    kw = [str(k).strip() for k in (deep_crawl_keywords or []) if str(k).strip()]
    kw_sample = kw[:8]
    logger.info(
        "[Crawl4AI] start base_url=%s urls=%s timeout_s=%.1f stream=%s deep_crawl=%s strategy=%s max_depth=%s max_pages=%s keywords=%s proxy=%s",
        resolved_base_url,
        len(urls),
        float(timeout_seconds),
        bool(stream),
        bool(deep_crawl),
        deep_crawl_strategy,
        deep_crawl_max_depth,
        deep_crawl_max_pages,
        kw_sample,
        _safe_proxy_server(proxy_config),
    )


def _log_crawl_results(*, normalized: List[Dict[str, Any]], mode: str, http_status: Optional[int] = None) -> None:
    success_count = sum(1 for r in (normalized or []) if r.get("success"))
    fail_count = sum(1 for r in (normalized or []) if not r.get("success"))
    logger.info(
        "[Crawl4AI] done mode=%s total=%s success=%s failed=%s http_status=%s",
        mode,
        len(normalized or []),
        success_count,
        fail_count,
        http_status,
    )

    max_log_pages = 5
    for i, r in enumerate((normalized or [])[:max_log_pages]):
        if not isinstance(r, dict):
            continue
        url = r.get("url")
        ok = bool(r.get("success"))
        status_code = r.get("status_code")
        metadata = r.get("metadata") if isinstance(r.get("metadata"), dict) else {}
        depth = metadata.get("depth")
        score = metadata.get("score")

        if ok:
            text = _result_text_content(r)
            snippet = " ".join(str(text).split())[:240]
            logger.info(
                "[Crawl4AI] page[%s] ok url=%s status=%s depth=%s score=%s snippet=%s",
                i,
                url,
                status_code,
                depth,
                score,
                snippet,
            )
        else:
            err = r.get("error_message") or ""
            logger.warning(
                "[Crawl4AI] page[%s] fail url=%s status=%s depth=%s score=%s error=%s",
                i,
                url,
                status_code,
                depth,
                score,
                err,
            )


async def crawl4ai_crawl(
    urls: List[str],
    *,
    base_url: Optional[str] = None,
    timeout_seconds: float = 60.0,
    headless: bool = True,
    cache_mode: str = "bypass",
    page_timeout_ms: Optional[int] = None,
    wait_for: Optional[str] = None,
    delay_before_return_html: Optional[float] = None,
    stream: bool = False,
    proxy_config: Optional[Any] = None,
    deep_crawl: bool = False,
    deep_crawl_strategy: Optional[str] = None,
    deep_crawl_max_depth: Optional[int] = None,
    deep_crawl_max_pages: Optional[int] = None,
    deep_crawl_include_external: bool = False,
    deep_crawl_keywords: Optional[List[str]] = None,
    deep_crawl_allowed_domains: Optional[List[str]] = None,
    deep_crawl_url_patterns: Optional[List[str]] = None,
    llm_provider: Optional[str] = None,
    llm_model: Optional[str] = None,
    llm_api_token: Optional[str] = None,
    llm_base_url: Optional[str] = None,
    llm_temperature: Optional[float] = None,
    llm_max_tokens: Optional[int] = None,
    extraction_instruction: Optional[str] = None,
    extraction_schema: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    if not urls:
        return []

    resolved_base_url = _get_base_url(base_url)

    _log_crawl_start(
        resolved_base_url=resolved_base_url,
        urls=urls,
        timeout_seconds=timeout_seconds,
        stream=stream,
        deep_crawl=deep_crawl,
        deep_crawl_strategy=deep_crawl_strategy,
        deep_crawl_max_depth=deep_crawl_max_depth,
        deep_crawl_max_pages=deep_crawl_max_pages,
        deep_crawl_keywords=deep_crawl_keywords,
        proxy_config=proxy_config,
    )

    try:
        from crawl4ai.docker_client import Crawl4aiDockerClient
        from crawl4ai import BrowserConfig, CrawlerRunConfig

        extraction_strategy = None
        if extraction_instruction:
            from crawl4ai import LLMConfig
            from crawl4ai import LLMExtractionStrategy

            provider_string = _build_llm_provider(llm_provider, llm_model)
            if not provider_string:
                raise Crawl4AIToolError("llm_provider and llm_model are required when extraction_instruction is provided")

            llm_config_kwargs: Dict[str, Any] = {
                "provider": provider_string,
                "api_token": llm_api_token,
            }
            if llm_base_url is not None:
                llm_config_kwargs["base_url"] = llm_base_url
            if llm_temperature is not None:
                llm_config_kwargs["temperature"] = llm_temperature
            elif _requires_temperature_one(provider_string):
                llm_config_kwargs["temperature"] = 1.0
            if llm_max_tokens is not None:
                llm_config_kwargs["max_tokens"] = llm_max_tokens

            strategy_kwargs: Dict[str, Any] = {
                "llm_config": LLMConfig(**llm_config_kwargs),
                "instruction": extraction_instruction,
            }
            if extraction_schema is not None:
                strategy_kwargs["schema"] = extraction_schema
                strategy_kwargs["extraction_type"] = "schema"
            else:
                strategy_kwargs["extraction_type"] = "block"

            extraction_strategy = LLMExtractionStrategy(**strategy_kwargs)

        crawler_params: Dict[str, Any] = {"stream": bool(stream)}
        if extraction_strategy is not None:
            crawler_params["extraction_strategy"] = extraction_strategy

        if proxy_config is not None:
            crawler_params["proxy_config"] = proxy_config

        if cache_mode is not None:
            try:
                from crawl4ai import CacheMode

                if str(cache_mode).lower() == "bypass":
                    crawler_params["cache_mode"] = CacheMode.BYPASS
                else:
                    crawler_params["cache_mode"] = cache_mode
            except Exception:
                crawler_params["cache_mode"] = cache_mode

        if page_timeout_ms is not None:
            crawler_params["page_timeout"] = page_timeout_ms
        if wait_for is not None:
            crawler_params["wait_for"] = wait_for
        if delay_before_return_html is not None:
            crawler_params["delay_before_return_html"] = delay_before_return_html

        if deep_crawl:
            strategy_name = (deep_crawl_strategy or "best_first").strip().lower()
            if strategy_name not in ("best_first", "bestfirst"):
                raise Crawl4AIToolError(f"Unsupported deep_crawl_strategy: {deep_crawl_strategy}")

            from crawl4ai.deep_crawling import BestFirstCrawlingStrategy
            from crawl4ai.deep_crawling.scorers import KeywordRelevanceScorer
            from crawl4ai.deep_crawling.filters import FilterChain, DomainFilter, URLPatternFilter, ContentTypeFilter

            keywords = [str(k).strip() for k in (deep_crawl_keywords or []) if str(k).strip()]
            url_scorer = None
            if keywords:
                url_scorer = KeywordRelevanceScorer(keywords=keywords, weight=0.7)

            allowed_domains = [str(d).strip().lower() for d in (deep_crawl_allowed_domains or []) if str(d).strip()]
            if not allowed_domains:
                seed_domain = _url_domain(urls[0]) if urls else ""
                if seed_domain:
                    allowed_domains = [seed_domain]

            filters: List[Any] = [ContentTypeFilter(allowed_types=["text/html"])]
            if allowed_domains:
                filters.append(DomainFilter(allowed_domains=allowed_domains))
            if deep_crawl_url_patterns:
                patterns = [str(p).strip() for p in deep_crawl_url_patterns if str(p).strip()]
                if patterns:
                    filters.append(URLPatternFilter(patterns=patterns))

            filter_chain = FilterChain(filters) if filters else None

            strategy_kwargs: Dict[str, Any] = {
                "max_depth": int(deep_crawl_max_depth) if deep_crawl_max_depth is not None else 2,
                "include_external": bool(deep_crawl_include_external),
                "url_scorer": url_scorer,
                "max_pages": int(deep_crawl_max_pages) if deep_crawl_max_pages is not None else None,
                "filter_chain": filter_chain,
            }
            strategy_kwargs = {k: v for k, v in strategy_kwargs.items() if v is not None}

            crawler_params["deep_crawl_strategy"] = BestFirstCrawlingStrategy(**strategy_kwargs)

        browser_config = BrowserConfig(headless=headless)
        crawler_config = CrawlerRunConfig(**crawler_params)

        async with Crawl4aiDockerClient(base_url=resolved_base_url, timeout=timeout_seconds) as client:
            try:
                if stream:
                    results: List[Any] = []
                    async for result in await client.crawl(
                        urls,
                        browser_config=browser_config,
                        crawler_config=crawler_config,
                    ):
                        results.append(result)
                    normalized = _normalize_results(results)
                    _log_crawl_results(normalized=normalized, mode="python_stream")
                    return normalized

                result = await client.crawl(
                    urls,
                    browser_config=browser_config,
                    crawler_config=crawler_config,
                )
                normalized = _normalize_results(result)
                _log_crawl_results(normalized=normalized, mode="python")
                return normalized

            except Exception as e:
                logger.exception(
                    "[Crawl4AI] request failed mode=python urls=%s base_url=%s error=%s",
                    len(urls),
                    resolved_base_url,
                    _format_exception(e),
                )
                raise

    except ModuleNotFoundError:
        import aiohttp

        extraction_strategy_payload: Optional[Dict[str, Any]] = None
        if extraction_instruction:
            provider_string = _build_llm_provider(llm_provider, llm_model)
            if not provider_string:
                raise Crawl4AIToolError("llm_provider and llm_model are required when extraction_instruction is provided")

            llm_config_params: Dict[str, Any] = {
                "provider": provider_string,
            }
            if llm_api_token is not None:
                llm_config_params["api_token"] = llm_api_token
            if llm_base_url is not None:
                llm_config_params["base_url"] = llm_base_url
            if llm_temperature is not None:
                llm_config_params["temperature"] = llm_temperature
            elif _requires_temperature_one(provider_string):
                llm_config_params["temperature"] = 1.0
            if llm_max_tokens is not None:
                llm_config_params["max_tokens"] = llm_max_tokens

            strategy_params: Dict[str, Any] = {
                "llm_config": {"type": "LLMConfig", "params": llm_config_params},
                "instruction": extraction_instruction,
            }

            if extraction_schema is not None:
                strategy_params["schema"] = {"type": "dict", "value": extraction_schema}
                strategy_params["extraction_type"] = "schema"
            else:
                strategy_params["extraction_type"] = "block"

            extraction_strategy_payload = {"type": "LLMExtractionStrategy", "params": strategy_params}

        deep_crawl_strategy_payload: Optional[Dict[str, Any]] = None
        if deep_crawl:
            strategy_name = (deep_crawl_strategy or "best_first").strip().lower()
            if strategy_name not in ("best_first", "bestfirst"):
                raise Crawl4AIToolError(f"Unsupported deep_crawl_strategy: {deep_crawl_strategy}")

            keywords = [str(k).strip() for k in (deep_crawl_keywords or []) if str(k).strip()]
            url_scorer_payload: Optional[Dict[str, Any]] = None
            if keywords:
                url_scorer_payload = {
                    "type": "KeywordRelevanceScorer",
                    "params": {
                        "keywords": keywords,
                        "weight": 0.7,
                    },
                }

            allowed_domains = [str(d).strip().lower() for d in (deep_crawl_allowed_domains or []) if str(d).strip()]
            if not allowed_domains:
                seed_domain = _url_domain(urls[0]) if urls else ""
                if seed_domain:
                    allowed_domains = [seed_domain]

            filters_payload: List[Dict[str, Any]] = [
                {"type": "ContentTypeFilter", "params": {"allowed_types": ["text/html"]}},
            ]
            if allowed_domains:
                filters_payload.append({"type": "DomainFilter", "params": {"allowed_domains": allowed_domains}})

            patterns = [str(p).strip() for p in (deep_crawl_url_patterns or []) if str(p).strip()]
            if patterns:
                filters_payload.append({"type": "URLPatternFilter", "params": {"patterns": patterns}})

            filter_chain_payload = {"type": "FilterChain", "params": {"filters": filters_payload}}

            strategy_params: Dict[str, Any] = {
                "max_depth": int(deep_crawl_max_depth) if deep_crawl_max_depth is not None else 2,
                "include_external": bool(deep_crawl_include_external),
                "max_pages": int(deep_crawl_max_pages) if deep_crawl_max_pages is not None else None,
                "url_scorer": url_scorer_payload,
                "filter_chain": filter_chain_payload,
            }
            strategy_params = {k: v for k, v in strategy_params.items() if v is not None}
            deep_crawl_strategy_payload = {"type": "BestFirstCrawlingStrategy", "params": strategy_params}

        payload: Dict[str, Any] = {
            "urls": urls,
            "browser_config": {"type": "BrowserConfig", "params": {"headless": headless}},
            "crawler_config": {
                "type": "CrawlerRunConfig",
                "params": {
                    "stream": bool(stream),
                    "cache_mode": cache_mode,
                    "page_timeout": page_timeout_ms,
                    "wait_for": wait_for,
                    "delay_before_return_html": delay_before_return_html,
                    "extraction_strategy": extraction_strategy_payload,
                    "proxy_config": proxy_config,
                    "deep_crawl_strategy": deep_crawl_strategy_payload,
                },
            },
        }
        payload["crawler_config"]["params"] = {
            k: v for k, v in payload["crawler_config"]["params"].items() if v is not None
        }

        timeout = aiohttp.ClientTimeout(total=timeout_seconds)
        async with aiohttp.ClientSession(timeout=timeout) as session:
            try:
                async with session.post(f"{resolved_base_url}/crawl", json=payload) as resp:
                    data = await resp.json(content_type=None)
                    normalized = _normalize_results(data)
                    _log_crawl_results(normalized=normalized, mode="http", http_status=resp.status)
                    return normalized
            except Exception as e:
                logger.exception(
                    "[Crawl4AI] request failed mode=http urls=%s base_url=%s error=%s",
                    len(urls),
                    resolved_base_url,
                    _format_exception(e),
                )
                raise
