"""
Scrape & Answer Agent
Uses Crawl4AI for website scraping (no search) and an LLM to answer the user prompt.
Returns plain text only (no sources).
"""

import logging
import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, TypedDict
from urllib.parse import urlparse, unquote

from pydantic import BaseModel, Field
from pydantic_ai import Agent, RunContext
from langgraph.graph import StateGraph, END, START

from config import config
from backend.crawl4ai_tool import crawl4ai_crawl, Crawl4AIToolError


logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


MAX_URLS = 3
MAX_CONTEXT_CHARS = 12000
DEEP_CRAWL_MAX_DEPTH = 3
DEEP_CRAWL_MAX_PAGES = 4


def _looks_like_url(value: str) -> bool:
    v = (value or "").strip()
    if not v:
        return False
    if v.startswith("http://") or v.startswith("https://"):
        return True
    if " " in v:
        return False
    if "/" in v:
        return False
    return "." in v


def _normalize_url(value: str) -> Optional[str]:
    v = (value or "").strip()
    if not v:
        return None
    if v.startswith("http://") or v.startswith("https://"):
        return v
    if _looks_like_url(v):
        return f"https://{v}"
    return None


def _url_domain(url: str) -> str:
    try:
        host = (urlparse(url).hostname or "").lower()
    except Exception:
        return ""
    if host.startswith("www."):
        host = host[4:]
    return host


def _parse_domains_csv(value: str) -> List[str]:
    if not value:
        return []
    parts = [p.strip().lower() for p in str(value).split(",")]
    return [p for p in parts if p]


def _domain_matches(host: str, suffix: str) -> bool:
    host = (host or "").lower()
    suffix = (suffix or "").lower().lstrip(".")
    if not host or not suffix:
        return False
    return host == suffix or host.endswith(f".{suffix}")


def _looks_blocked(result: Dict[str, Any]) -> bool:
    status = result.get("status_code")
    try:
        status_i = int(status) if status is not None else None
    except Exception:
        status_i = None

    if status_i in (401, 403, 407, 429, 503):
        return True

    extracted_raw = result.get("extracted_content")
    extracted = extracted_raw if isinstance(extracted_raw, str) else ""

    markdown_value = result.get("markdown")
    markdown_text = ""
    if isinstance(markdown_value, dict):
        raw_md = markdown_value.get("raw_markdown")
        markdown_text = raw_md if isinstance(raw_md, str) else ""
    elif isinstance(markdown_value, str):
        markdown_text = markdown_value

    content = extracted or markdown_text
    sample = " ".join(str(content).lower().split())
    for token in (
        "session_verification",
        "verify you are human",
        "captcha",
        "access denied",
        "proxy authentication required",
        "cloudflare",
        "unusual traffic",
    ):
        if token in sample:
            return True
    return False


def _extract_urls(prompt: str, template_variables: Dict[str, str]) -> List[str]:
    urls: List[str] = []

    for _, raw in (template_variables or {}).items():
        u = _normalize_url(str(raw))
        if u:
            urls.append(u)

    for match in re.findall(r"https?://[^\s\]\)\"\']+", prompt or ""):
        urls.append(match)

    deduped: List[str] = []
    seen = set()
    for u in urls:
        if u not in seen:
            seen.add(u)
            deduped.append(u)

    return deduped[:MAX_URLS]


class ScrapeAnswerState(TypedDict):
    query: str
    template_variables: Dict[str, str]
    crawl4ai_base_url: str
    llm_provider: Optional[str]
    llm_model: Optional[str]
    llm_api_token: Optional[str]
    llm_base_url: Optional[str]
    scraped_context: str
    final_answer: str
    error: Optional[str]


class ScrapeAnswerResult(BaseModel):
    answer: str = Field(description="The plain text answer")
    confidence: float = Field(description="Confidence score from 0 to 1", ge=0, le=1)
    reasoning: str = Field(description="Brief explanation of the reasoning")


@dataclass
class ScrapeAnswerDependencies:
    query: str
    template_variables: Dict[str, str]
    crawl4ai_base_url: str
    llm_provider: Optional[str] = None
    llm_model: Optional[str] = None
    llm_api_token: Optional[str] = None
    llm_base_url: Optional[str] = None
    max_scrapes: int = MAX_URLS
    urls_scraped: int = 0
    scraped_pages: List[Dict[str, Any]] = field(default_factory=list)


ANSWER_SYSTEM_PROMPT = (
    "You are a Scrape & Answer agent. Your job is to answer the user's question using ONLY content scraped from the URL(s) referenced in the prompt/context variables. "
    "You have access to one tool: scrape_urls (Crawl4AI deep crawl). "
    "First, identify the most relevant seed URL from the provided context variables or from URLs present in the prompt. "
    "Then call scrape_urls with: (1) a single seed URL, and (2) a list of KEYWORDS derived from the question that indicate what pages/sections to prioritize. "
    "Use specific keywords that match the user's question. Keep the keyword list short (5-12). "
    "The crawler is restricted to the seed URL's domain; do NOT attempt to scrape other domains. "
    "Example (product/pricing): scrape_urls(url=\"https://example.com\", keywords=[\"pricing\", \"customers\", \"enterprise\", \"case study\", \"product\"]). "
    "Example (Crunchbase funding): scrape_urls(url=\"https://www.crunchbase.com/organization/example\", keywords=[\"total funding\", \"funding rounds\", \"series\", \"raised\", \"investors\", \"valuation\"]). "
    "Example (founder blog post key points): scrape_urls(url=\"https://example.com/blog/founder-post\", keywords=[\"key points\", \"takeaways\", \"main ideas\", \"strategy\", \"lesson\", \"opinion\"]). "
    "After you receive scraped content, answer the question using ONLY that content. "
    "If you cannot find a valid URL or the scraped content does not support a definitive answer, say so briefly. "
    "Return a short plain-text answer (no markdown tables, no JSON). "
    "IMPORTANT: If you could not fulfill the request for any reason (scraping failed, no relevant content found, URL invalid, etc.), prefix your response with 🔴 followed by a space."
)


def create_answer_agent(model):
    """Factory function to create answer agent with dynamic model."""
    agent = Agent(
        model,
        deps_type=ScrapeAnswerDependencies,
        output_type=ScrapeAnswerResult,
        system_prompt=ANSWER_SYSTEM_PROMPT,
    )
    
    # Register tool on the dynamically created agent
    @agent.tool
    async def scrape_urls(
        ctx: RunContext[ScrapeAnswerDependencies],
        url: str,
        keywords: List[str],
        url_patterns: Optional[List[str]] = None,
    ) -> str:
        """Scrape content from URL using Crawl4AI deep crawl."""
        return await _scrape_urls_impl(ctx, url, keywords, url_patterns)
    
    return agent


async def _scrape_urls_impl(
    ctx: RunContext[ScrapeAnswerDependencies],
    url: str,
    keywords: List[str],
    url_patterns: Optional[List[str]] = None,
) -> str:
    deps = ctx.deps

    seed_url = _normalize_url(str(url))
    if not seed_url:
        return "No valid URL provided to scrape."

    kw = [str(k).strip() for k in (keywords or []) if str(k).strip()]
    if not kw:
        return "No keywords provided. Provide keywords to prioritize relevant pages (e.g. pricing, customers, product)."

    extraction_instruction = (
        "Extract the main content from this webpage that is relevant to answering the user's question. "
        "Ignore navigation, ads, footers, and irrelevant boilerplate."
    )

    crawl_kwargs_base: Dict[str, Any] = {
        "base_url": deps.crawl4ai_base_url,
        "timeout_seconds": 180.0,
        "headless": True,
        "cache_mode": "bypass",
        "stream": False,
    }

    if deps.llm_provider and deps.llm_api_token:
        crawl_kwargs_base["extraction_instruction"] = extraction_instruction
        crawl_kwargs_base["llm_provider"] = deps.llm_provider
        crawl_kwargs_base["llm_model"] = deps.llm_model
        crawl_kwargs_base["llm_api_token"] = deps.llm_api_token
        if deps.llm_base_url:
            crawl_kwargs_base["llm_base_url"] = deps.llm_base_url

    proxy_url = (getattr(config, "crawl4ai_proxy_url", "") or "").strip()
    always_proxy_domains = set(_parse_domains_csv(getattr(config, "crawl4ai_always_proxy_domains", "") or ""))
    seed_domain = _url_domain(seed_url)
    should_proxy_domain = bool(seed_domain) and any(_domain_matches(seed_domain, d) for d in always_proxy_domains)

    proxy_config: Optional[Dict[str, Any]] = None
    if proxy_url:
        try:
            parsed = urlparse(proxy_url)
            if parsed.scheme and parsed.hostname and parsed.port:
                server = f"{parsed.scheme}://{parsed.hostname}:{parsed.port}"
                if parsed.username or parsed.password:
                    proxy_config = {
                        "server": server,
                        "username": unquote(parsed.username or ""),
                        "password": unquote(parsed.password or ""),
                    }
                else:
                    proxy_config = {"server": server}
            else:
                proxy_config = {"server": proxy_url}
        except Exception:
            proxy_config = None

    async def _crawl(*, use_proxy: bool) -> List[Dict[str, Any]]:
        kwargs: Dict[str, Any] = {
            **crawl_kwargs_base,
            "urls": [seed_url],
            "deep_crawl": True,
            "deep_crawl_strategy": "best_first",
            "deep_crawl_max_depth": DEEP_CRAWL_MAX_DEPTH,
            "deep_crawl_max_pages": DEEP_CRAWL_MAX_PAGES,
            "deep_crawl_include_external": False,
            "deep_crawl_keywords": kw,
            "deep_crawl_allowed_domains": [seed_domain] if seed_domain else None,
            "deep_crawl_url_patterns": url_patterns,
            "stream": False,
        }
        if use_proxy and proxy_config is not None:
            kwargs["proxy_config"] = proxy_config
        return await crawl4ai_crawl(**kwargs)

    def _pick_seed_result(items: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        for item in items or []:
            if isinstance(item, dict) and (item.get("url") == seed_url):
                return item
        return next((item for item in (items or []) if isinstance(item, dict)), None)

    try:
        results = await _crawl(use_proxy=bool(should_proxy_domain and proxy_config is not None))
    except Crawl4AIToolError as e:
        if should_proxy_domain and proxy_config is not None:
            try:
                results = await _crawl(use_proxy=False)
            except Exception as e2:
                return f"Scraping failed: {str(e2)}"
        else:
            return f"Scraping failed: {str(e)}"
    except Exception as e:
        if should_proxy_domain and proxy_config is not None:
            try:
                results = await _crawl(use_proxy=False)
            except Exception as e2:
                return f"Scraping failed: {str(e2)}"
        else:
            return f"Scraping failed: {str(e)}"

    if (not should_proxy_domain) and proxy_config is not None:
        seed_result = _pick_seed_result(results or [])
        if seed_result is not None and _looks_blocked(seed_result):
            try:
                retry_results = await _crawl(use_proxy=True)
                retry_seed = _pick_seed_result(retry_results or [])
                if retry_seed is not None and not _looks_blocked(retry_seed):
                    results = retry_results
            except Exception:
                pass

    formatted: List[str] = []
    for r in results or []:
        if not isinstance(r, dict):
            continue
        url = r.get("url") or ""
        success = bool(r.get("success"))
        extracted_raw = r.get("extracted_content")
        extracted = (extracted_raw or "").strip() if isinstance(extracted_raw, str) else ""

        markdown_value = r.get("markdown")
        markdown_text = ""
        if isinstance(markdown_value, dict):
            raw_md = markdown_value.get("raw_markdown")
            markdown_text = (raw_md or "").strip() if isinstance(raw_md, str) else ""
        elif isinstance(markdown_value, str):
            markdown_text = (markdown_value or "").strip()

        content = extracted or markdown_text
        if not success:
            err = r.get("error_message") or "Failed to scrape"
            formatted.append(f"URL: {url}\nError: {err}")
            deps.scraped_pages.append({"url": url, "success": False, "error": err})
            deps.urls_scraped += 1
            continue

        if not content:
            formatted.append(f"URL: {url}\nNo content extracted")
            deps.scraped_pages.append({"url": url, "success": True, "content": ""})
            deps.urls_scraped += 1
            continue

        truncated = content[:4000]
        formatted.append(f"URL: {url}\nContent:\n{truncated}")
        deps.scraped_pages.append({"url": url, "success": True, "content": content[:8000]})
        deps.urls_scraped += 1

    return "\n\n---\n\n".join(formatted)


async def scrape_and_answer_node(state: ScrapeAnswerState) -> ScrapeAnswerState:
    try:
        prompt = state["query"]
        template_variables = state.get("template_variables", {})

        deps = ScrapeAnswerDependencies(
            query=prompt,
            template_variables=template_variables,
            crawl4ai_base_url=state.get("crawl4ai_base_url") or "",
            llm_provider=state.get("llm_provider"),
            llm_model=state.get("llm_model"),
            llm_api_token=state.get("llm_api_token"),
            llm_base_url=state.get("llm_base_url"),
        )

        urls_hint = _extract_urls(prompt, template_variables)
        context_lines: List[str] = []
        if template_variables:
            context_lines.append("Context variables:")
            for k, v in template_variables.items():
                context_lines.append(f"- {k}: {v}")
        if urls_hint:
            context_lines.append("\nCandidate URLs (hint):")
            for u in urls_hint:
                context_lines.append(f"- {u}")

        agent_prompt = "\n".join(context_lines).strip()
        if agent_prompt:
            agent_prompt = f"{agent_prompt}\n\nQuestion:\n{prompt}"
        else:
            agent_prompt = prompt

        # Get dynamic model from state or fall back to config
        model = config.get_pydantic_ai_model(
            "default",
            llm_provider=state.get("llm_provider"),
            llm_model=state.get("llm_model"),
            llm_api_token=state.get("llm_api_token"),
            llm_base_url=state.get("llm_base_url"),
        )
        
        # Create agent dynamically with the correct model
        answer_agent = create_answer_agent(model)
        
        result = await answer_agent.run(agent_prompt, deps=deps)

        if hasattr(result, "output") and result.output:
            state["final_answer"] = (result.output.answer or "").strip() or "No answer generated"
        else:
            state["final_answer"] = "No answer generated"

        scraped_parts: List[str] = []
        for p in (deps.scraped_pages or []):
            if not isinstance(p, dict):
                continue
            url = p.get("url") or ""
            content = (p.get("content") or "").strip()
            if url and content:
                scraped_parts.append(f"URL: {url}\n{content}")

        context = "\n\n".join(scraped_parts).strip()
        if len(context) > MAX_CONTEXT_CHARS:
            context = context[:MAX_CONTEXT_CHARS]
        state["scraped_context"] = context

    except Crawl4AIToolError as e:
        logger.error(f"[SCRAPE ANSWER] Crawl4AI error: {e}")
        state["error"] = str(e)
        state["final_answer"] = f"Scraping failed: {str(e)}"

    except Exception as e:
        logger.error(f"[SCRAPE ANSWER] Node error: {e}")
        state["error"] = str(e)
        state["final_answer"] = f"Scrape & Answer failed: {str(e)}"

    return state


def create_scrape_answer_graph():
    workflow = StateGraph(ScrapeAnswerState)
    workflow.add_node("scrape_and_answer", scrape_and_answer_node)
    workflow.add_edge(START, "scrape_and_answer")
    workflow.add_edge("scrape_and_answer", END)
    return workflow.compile()


async def scrape_answer_with_graph(
    prompt: str,
    template_variables: Dict[str, str],
    *,
    crawl4ai_base_url: Optional[str] = None,
    llm_provider: Optional[str] = None,
    llm_model: Optional[str] = None,
    llm_api_token: Optional[str] = None,
    llm_base_url: Optional[str] = None,
) -> Dict[str, Any]:
    try:
        graph = create_scrape_answer_graph()

        # crawl4ai_base_url in the tool resolves from env too, but we pass it explicitly
        resolved_base_url = crawl4ai_base_url or getattr(config, "crawl4ai_base_url", None) or "http://localhost:11235"

        initial_state: ScrapeAnswerState = {
            "query": prompt,
            "template_variables": template_variables or {},
            "crawl4ai_base_url": resolved_base_url,
            "llm_provider": llm_provider,
            "llm_model": llm_model,
            "llm_api_token": llm_api_token,
            "llm_base_url": llm_base_url,
            "scraped_context": "",
            "final_answer": "",
            "error": None,
        }

        final_state = await graph.ainvoke(initial_state)
        return {"answer": final_state.get("final_answer", "No answer generated")}

    except Exception as e:
        logger.error(f"[SCRAPE ANSWER] Graph failed: {e}")
        return {"answer": f"Scrape & Answer failed: {str(e)}"}
