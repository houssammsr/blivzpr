"""
Eagle Research Agent - Two-agent architecture using Pydantic AI and LangGraph
Uses Brave Search API for web search and Crawl4AI for page scraping
Designed for efficient research with early-stop when answer is found
"""

import asyncio
import logging
from typing import Dict, List, Any, Optional, Literal, TypedDict
from urllib.parse import urlparse, unquote
from dataclasses import dataclass, field

from pydantic import BaseModel, Field
from pydantic_ai import Agent, RunContext
from langgraph.graph import StateGraph, END, START

# Import configuration
from config import config

# Import tools
from backend.brave_search_tool import brave_web_search, BraveSearchToolError
from backend.crawl4ai_tool import crawl4ai_crawl, Crawl4AIToolError

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def _parse_domains_csv(value: str) -> List[str]:
    if not value:
        return []
    parts = [p.strip().lower() for p in str(value).split(",")]
    return [p for p in parts if p]


def _url_domain(url: str) -> str:
    try:
        host = (urlparse(url).hostname or "").lower()
    except Exception:
        return ""
    if host.startswith("www."):
        host = host[4:]
    return host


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

    if status_i in (301, 302, 303, 307, 308, 401, 403, 429, 503):
        return True

    content = (result.get("extracted_content") or result.get("markdown") or "")
    sample = " ".join(str(content).lower().split())
    for token in (
        "session_verification",
        "verify you are human",
        "captcha",
        "access denied",
        "cloudflare",
        "unusual traffic",
    ):
        if token in sample:
            return True
    return False

# ----------------------------------------
# Constants - Limits
# ----------------------------------------
MAX_SEARCH_QUERIES = 9   # 3 per round × 3 rounds
MAX_SCRAPED_URLS = 18    # 6 per round × 3 rounds
INITIAL_SEARCH_QUERIES = 3
INITIAL_SCRAPE_URLS = 6

# ----------------------------------------
# Helper: Normalize sources to {title, url}
# ----------------------------------------
def _normalize_sources(raw_sources: List[Any]) -> List[Dict[str, str]]:
    """Coerce a list of mixed-shaped sources into a canonical list of {title, url} dicts."""
    normalized: List[Dict[str, str]] = []
    seen_urls = set()

    for s in raw_sources or []:
        title = ""
        url = ""

        if isinstance(s, dict):
            title = s.get("title") or s.get("name") or s.get("label") or ""
            url = s.get("url") or s.get("link") or s.get("href") or ""
        elif isinstance(s, str):
            if s.startswith("http://") or s.startswith("https://"):
                url = s
            else:
                title = s
        else:
            continue

        title = str(title) if title else ""
        url = str(url) if url else ""

        if not title and url:
            title = url
        if not title:
            title = "Source"

        if url:
            if url in seen_urls:
                continue
            seen_urls.add(url)

        normalized.append({"title": title, "url": url})

    return normalized


# ========================================
# State and Data Models
# ========================================

class EagleState(TypedDict):
    """State for the Eagle research workflow"""
    query: str
    template_variables: Dict[str, str]
    brave_api_key: str
    crawl4ai_base_url: str
    llm_provider: Optional[str]
    llm_model: Optional[str]
    llm_api_token: Optional[str]
    llm_base_url: Optional[str]
    search_results: List[Dict[str, Any]]
    scraped_pages: List[Dict[str, Any]]
    research_notes: str
    final_answer: str
    sources: List[Dict[str, str]]
    error: Optional[str]
    answer_found: bool
    searches_performed: int
    urls_scraped: int


class EagleResult(BaseModel):
    """Structured output from the extraction agent"""
    answer: str = Field(description="The concise answer to the research question")
    confidence: float = Field(description="Confidence score from 0 to 1", ge=0, le=1)
    sources: List[Dict[str, str]] = Field(description="List of sources used")
    reasoning: str = Field(description="Brief explanation of the reasoning")


@dataclass
class EagleDependencies:
    """Dependencies for the Eagle research agent"""
    brave_api_key: str
    crawl4ai_base_url: str
    query: str
    template_variables: Dict[str, str]
    llm_provider: Optional[str] = None
    llm_model: Optional[str] = None
    llm_api_token: Optional[str] = None
    llm_base_url: Optional[str] = None
    max_searches: int = MAX_SEARCH_QUERIES
    max_scrapes: int = MAX_SCRAPED_URLS
    search_results: List[Dict[str, Any]] = field(default_factory=list)
    scraped_pages: List[Dict[str, Any]] = field(default_factory=list)
    searches_performed: int = 0
    urls_scraped: int = 0
    answer_found: bool = False


# ========================================
# Pydantic AI Agents - Created dynamically at runtime
# ========================================

RESEARCH_SYSTEM_PROMPT = """You are Eagle, an expert web research agent modeled after Perplexity's search approach.
Your job is to find accurate, up-to-date information to answer research questions through iterative searching and scraping.

You have access to two tools:
1. brave_search: Search the web using Brave Search API
2. scrape_urls: Scrape and extract content from web pages using Crawl4AI

STRATEGY (follow this iterative approach):

ROUND 1 - Initial Discovery:
- Generate 3 focused search queries targeting different aspects of the question
- Review the search results and identify the 6 most promising URLs
- Scrape those URLs to extract detailed content
- Analyze findings: Do you have enough information to answer confidently?

ROUND 2 - Refinement (if needed):
- Based on what you learned in Round 1, generate 3 NEW refined search queries
- Use specific terms, names, dates, or details discovered in Round 1
- Scrape 6 more relevant URLs from these new results
- Analyze: Is the answer now complete?

ROUND 3 - Final Push (if still incomplete):
- Generate 3 final search queries with alternative phrasings or sources
- Scrape remaining relevant URLs
- Compile all findings into a comprehensive answer

LIMITS:
- Maximum 9 search queries total (3 per round)
- Maximum 18 URLs scraped total (6 per round)
- STOP EARLY if you find a confident answer before hitting limits, example if you find enough info's after round 1 stop there.
- If you're about to say "no evidence found" or "no information available", you MUST have used tools up to the limits first

IMPORTANT RULES:
- Don't stick to only the company's own website - search news sites, LinkedIn, Crunchbase, Y Combinator, funding databases
- Each round should use DIFFERENT search queries (not repeating previous ones)
- Leverage findings from previous rounds to craft better queries

EXAMPLE - Research Question: "Has aegishealth.us raised funding in the past year? if yeas how much and give me details about that. Also is the company a ycombinator company"

Round 1 searches:
- "aegishealth.us funding rounds 2024 2025"
- "aegishealth.us YC combinator startup"  
- "aegishealth.us investment raised"
→ Reviewed and Scraped 6 most relevant URLs and sources:
  • aegishealth.us (company site)
  • ycombinator.com/companies/aegis (official YC page)
  • fiercehealthcare.com (Aegis Ventures article)
  • sweetspot.health (funding announcement)
  • prnewswire.com (press release)
  • healthcare-brew.com (founder interview)
→ Finding: Discovered they are "Aegis (YC X25)" but funding amount unclear

Round 2 searches (refined based on Round 1 findings):
- "Aegis YC X25 seed funding amount 2025"
- "aegishealth.us raised capital details"
→ Reviewed 6 sources and Scraped 6 more URLs :
  • extruct.ai (Y Combinator X25 Batch Companies database)
  • globenewswire.com (funding announcements)
  • relixir.ai (YC X25 Journey: Funding Details)
  • piraiee.com (HealthTech funding tracker)
  • secondtalent.com (AI Startups That Raised Funding Nov 2025)
  • fundediq.co (Recently Funded Seed Startups Nov-2025)
→ Now have complete picture: YC X25 batch, funding details confirmed

When you have gathered sufficient information, provide a clear, comprehensive summary of your findings with sources.
"""


def create_research_agent(model):
    """Factory function to create research agent with dynamic model."""
    agent = Agent(
        model,
        deps_type=EagleDependencies,
        system_prompt=RESEARCH_SYSTEM_PROMPT
    )
    
    # Register tools on the dynamically created agent
    @agent.tool
    async def brave_search(ctx: RunContext[EagleDependencies], query: str) -> str:
        """Search the web using Brave Search API."""
        return await _brave_search_impl(ctx, query)
    
    @agent.tool
    async def scrape_urls(ctx: RunContext[EagleDependencies], urls: List[str]) -> str:
        """Scrape content from URLs using Crawl4AI."""
        return await _scrape_urls_impl(ctx, urls)
    
    return agent


async def _brave_search_impl(ctx: RunContext[EagleDependencies], query: str) -> str:
    """
    Search the web using Brave Search API.
    Returns a list of relevant results with titles, URLs, and descriptions.
    """
    deps = ctx.deps

    if deps.searches_performed >= deps.max_searches:
        return f"Search limit reached ({deps.max_searches} searches). Analyze existing results."

    try:
        logger.info(f"[EAGLE] brave_search called with query: '{query}'")

        result = await brave_web_search(
            query=query,
            api_key=deps.brave_api_key,
            count=10,
            safesearch="moderate",
            result_filter="web",
        )

        web_results = result.get("web", [])
        if not web_results:
            logger.warning(f"[EAGLE] No search results for query: {query}")
            return "No search results found for this query."

        formatted_results = []
        for i, r in enumerate(web_results[:10], 1):
            title = r.get("title", "No title")
            url = r.get("url", "")
            description = r.get("description", "")[:200]
            formatted_results.append(
                f"{i}. {title}\n   URL: {url}\n   Description: {description}"
            )
            deps.search_results.append({
                "title": title,
                "url": url,
                "description": description,
                "query": query,
            })

        deps.searches_performed += 1
        output = "\n\n".join(formatted_results)
        logger.info(f"[EAGLE] brave_search returned {len(formatted_results)} results")
        return output

    except BraveSearchToolError as e:
        logger.error(f"[EAGLE] Brave search error: {e}")
        return f"Search failed: {str(e)}"
    except Exception as e:
        logger.error(f"[EAGLE] Unexpected search error: {e}")
        return f"Search failed: {str(e)}"


async def _scrape_urls_impl(ctx: RunContext[EagleDependencies], urls: List[str]) -> str:
    """
    Scrape content from multiple URLs using Crawl4AI.
    Pass a list of URLs to scrape. Returns the extracted content from each page.
    """
    deps = ctx.deps

    remaining_quota = deps.max_scrapes - deps.urls_scraped
    if remaining_quota <= 0:
        return f"Scrape limit reached ({deps.max_scrapes} URLs). Analyze existing content."

    urls_to_scrape = urls[:remaining_quota]
    if not urls_to_scrape:
        return "No URLs provided to scrape."

    try:
        logger.info(f"[EAGLE] scrape_urls called with {len(urls_to_scrape)} URLs")

        # Build extraction instruction for LLM-powered content extraction
        extraction_instruction = (
            "Extract the main content from this webpage that is relevant to answering research questions. "
            "Focus on factual information, key details, names, dates, numbers, and important statements. "
            "Ignore navigation, ads, footers, and irrelevant boilerplate content."
        )

        # Prepare crawl4ai call with LLM extraction if config is available
        crawl_kwargs_base = {
            "base_url": deps.crawl4ai_base_url,
            "timeout_seconds": 45.0,
            "headless": True,
            "cache_mode": "bypass",
        }

        # Add LLM extraction if provider and token are configured
        if deps.llm_provider and deps.llm_api_token:
            crawl_kwargs_base["extraction_instruction"] = extraction_instruction
            crawl_kwargs_base["llm_provider"] = deps.llm_provider
            crawl_kwargs_base["llm_model"] = deps.llm_model
            crawl_kwargs_base["llm_api_token"] = deps.llm_api_token
            if deps.llm_base_url:
                crawl_kwargs_base["llm_base_url"] = deps.llm_base_url
            logger.info(f"[EAGLE] Using LLM extraction with provider: {deps.llm_provider}")
        else:
            logger.info("[EAGLE] No LLM config - using markdown extraction only")

        proxy_url = (getattr(config, 'crawl4ai_proxy_url', '') or '').strip()
        always_proxy_domains = set(_parse_domains_csv(getattr(config, 'crawl4ai_always_proxy_domains', '') or ''))

        proxy_urls: List[str] = []
        direct_urls: List[str] = []
        for u in urls_to_scrape:
            host = _url_domain(u)
            if any(_domain_matches(host, d) for d in always_proxy_domains):
                proxy_urls.append(u)
            else:
                direct_urls.append(u)

        proxy_config = None
        if proxy_url:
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

        async def _crawl_batch(batch_urls: List[str], *, use_proxy: bool) -> List[Dict[str, Any]]:
            if not batch_urls:
                return []
            kwargs = dict(crawl_kwargs_base)
            kwargs["urls"] = batch_urls
            if use_proxy and proxy_config is not None:
                kwargs["proxy_config"] = proxy_config
            return await crawl4ai_crawl(**kwargs)

        proxy_task = asyncio.create_task(_crawl_batch(proxy_urls, use_proxy=True))
        direct_task = asyncio.create_task(_crawl_batch(direct_urls, use_proxy=False))
        proxy_results, direct_results = await asyncio.gather(proxy_task, direct_task)

        results_by_url: Dict[str, Dict[str, Any]] = {}
        for r in (proxy_results or []):
            if isinstance(r, dict) and r.get("url"):
                results_by_url[r["url"]] = r
        for r in (direct_results or []):
            if isinstance(r, dict) and r.get("url"):
                results_by_url[r["url"]] = r

        # Retry blocked (direct-only) URLs with proxy
        blocked_retry_urls: List[str] = []
        if proxy_config is not None:
            for u in direct_urls:
                r = results_by_url.get(u)
                if r and _looks_blocked(r):
                    blocked_retry_urls.append(u)

        # Keep retry bounded to avoid dragging this task
        MAX_RETRY_URLS = 3
        blocked_retry_urls = blocked_retry_urls[:MAX_RETRY_URLS]
        if blocked_retry_urls:
            logger.info(f"[EAGLE] Retry with proxy for {len(blocked_retry_urls)} blocked URLs")
            retry_results = await _crawl_batch(blocked_retry_urls, use_proxy=True)
            for r in (retry_results or []):
                if isinstance(r, dict) and r.get("url"):
                    results_by_url[r["url"]] = r

        results: List[Dict[str, Any]] = []
        for u in urls_to_scrape:
            r = results_by_url.get(u)
            if r is not None:
                results.append(r)

        formatted_content = []
        for r in results:
            url = r.get("url", "unknown")
            success = r.get("success", False)
            extracted_raw = r.get("extracted_content")
            extracted = (extracted_raw or "").strip() if isinstance(extracted_raw, str) else ""

            markdown_value = r.get("markdown")
            markdown_text = ""
            if isinstance(markdown_value, dict):
                raw_md = markdown_value.get("raw_markdown")
                markdown_text = (raw_md or "").strip() if isinstance(raw_md, str) else ""
            elif isinstance(markdown_value, str):
                markdown_text = (markdown_value or "").strip()
            error = r.get("error_message", "")

            if not success:
                formatted_content.append(f"URL: {url}\nError: {error or 'Failed to scrape'}")
                continue

            content = extracted or markdown_text
            if not content:
                formatted_content.append(f"URL: {url}\nNo content extracted")
                continue

            content_truncated = content[:4000]
            formatted_content.append(f"URL: {url}\nContent:\n{content_truncated}")

            deps.scraped_pages.append({
                "url": url,
                "content": content[:8000],
                "success": True,
            })
            deps.urls_scraped += 1

        output = "\n\n---\n\n".join(formatted_content)
        logger.info(f"[EAGLE] scrape_urls scraped {len(results)} pages")
        return output

    except Crawl4AIToolError as e:
        logger.error(f"[EAGLE] Crawl4AI error: {e}")
        return f"Scraping failed: {str(e)}"
    except Exception as e:
        logger.error(f"[EAGLE] Unexpected scrape error: {e}")
        return f"Scraping failed: {str(e)}"


EXTRACTION_SYSTEM_PROMPT = """You are an expert at extracting and structuring information.
Given research notes and sources, provide a clear, concise answer.

Guidelines:
- Be direct and specific in your answer
- Include only verified information from the provided content
- Cite sources with their URLs
- Assign confidence based on source quality and information completeness
- Keep the answer focused on what was asked

IMPORTANT: If you could not fulfill the request for any reason (no relevant information found, research failed, insufficient data, etc.), prefix your answer with 🔴 followed by a space.
"""


def create_extraction_agent(model):
    """Factory function to create extraction agent with dynamic model."""
    return Agent(
        model,
        output_type=EagleResult,
        system_prompt=EXTRACTION_SYSTEM_PROMPT
    )


# ========================================
# LangGraph Workflow
# ========================================

async def research_node(state: EagleState) -> EagleState:
    """Research node that uses the research agent to gather information."""
    try:
        deps = EagleDependencies(
            brave_api_key=state.get("brave_api_key", ""),
            crawl4ai_base_url=state.get("crawl4ai_base_url", ""),
            query=state["query"],
            template_variables=state.get("template_variables", {}),
            llm_provider=state.get("llm_provider"),
            llm_model=state.get("llm_model"),
            llm_api_token=state.get("llm_api_token"),
            llm_base_url=state.get("llm_base_url"),
            max_searches=MAX_SEARCH_QUERIES,
            max_scrapes=MAX_SCRAPED_URLS,
        )

        prompt = state["query"]
        if state.get("template_variables"):
            context = "Context variables:\n"
            for key, value in state["template_variables"].items():
                context += f"- {key}: {value}\n"
            prompt = f"{context}\n\nQuestion: {prompt}"

        logger.info(f"[EAGLE] Starting research with prompt: '{prompt[:200]}...'")

        # Create research agent dynamically with the correct model
        model = config.get_pydantic_ai_model("default")
        research_agent = create_research_agent(model)
        
        result = await research_agent.run(prompt, deps=deps)

        notes_text = getattr(result, "output", "") or ""
        logger.info(f"[EAGLE] Research completed. Notes length: {len(str(notes_text))} chars")

        state["research_notes"] = str(notes_text)
        state["searches_performed"] = deps.searches_performed
        state["urls_scraped"] = deps.urls_scraped
        state["search_results"] = list(deps.search_results)
        state["scraped_pages"] = list(deps.scraped_pages)

    except Exception as e:
        logger.error(f"[EAGLE] Research node error: {e}")
        state["error"] = str(e)
        state["research_notes"] = f"Research failed: {str(e)}"

    return state


async def extraction_node(state: EagleState) -> EagleState:
    """Extraction node that structures the research into a final answer."""
    try:
        context = f"""
Research Question: {state['query']}

Research Notes:
{state.get('research_notes', 'No research notes available')}

Scraped Page Content:
"""
        for page in state.get("scraped_pages", [])[:6]:
            url = page.get("url", "")
            content = page.get("content", "")[:2000]
            context += f"\n--- {url} ---\n{content}\n"

        context += "\nSearch Results Found:\n"
        for r in state.get("search_results", [])[:10]:
            context += f"- {r.get('title', 'Unknown')}: {r.get('url', '')}\n"

        logger.info(f"[EAGLE] Starting extraction with context length: {len(context)} chars")

        # Create extraction agent dynamically with the correct model
        model = config.get_pydantic_ai_model("fast")
        extraction_agent = create_extraction_agent(model)
        
        result = await extraction_agent.run(context)

        if getattr(result, "output", None):
            state["final_answer"] = result.output.answer
            logger.info(f"[EAGLE] Extraction completed. Confidence: {result.output.confidence}")
        else:
            state["final_answer"] = state.get("research_notes", "No answer available")

        page_sources = [
            {"title": p.get("url", ""), "url": p.get("url", "")}
            for p in state.get("scraped_pages", [])
        ]
        if page_sources:
            state["sources"] = _normalize_sources(page_sources)
        elif getattr(result, "output", None) and getattr(result.output, "sources", None):
            state["sources"] = _normalize_sources(result.output.sources)
        else:
            fallback = [
                {"title": r.get("title", ""), "url": r.get("url", "")}
                for r in state.get("search_results", [])[:3]
            ]
            state["sources"] = _normalize_sources(fallback)

    except Exception as e:
        logger.error(f"[EAGLE] Extraction node error: {e}")
        state["error"] = str(e)
        state["final_answer"] = state.get("research_notes", "Extraction failed")

    return state


def create_eagle_graph():
    """Create the LangGraph workflow for Eagle research."""
    workflow = StateGraph(EagleState)

    workflow.add_node("research", research_node)
    workflow.add_node("extract", extraction_node)

    workflow.add_edge(START, "research")
    workflow.add_edge("research", "extract")
    workflow.add_edge("extract", END)

    return workflow.compile()


# ========================================
# Main Research Function
# ========================================

async def eagle_research(
    prompt: str,
    template_variables: Dict[str, str],
    brave_api_key: str,
    crawl4ai_base_url: str,
    llm_provider: Optional[str] = None,
    llm_model: Optional[str] = None,
    llm_api_token: Optional[str] = None,
    llm_base_url: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Main entry point for Eagle research agent.

    Args:
        prompt: The research question
        template_variables: Template variables for context
        brave_api_key: Brave Search API key
        crawl4ai_base_url: Crawl4AI service base URL
        llm_provider: Optional LLM provider for Crawl4AI extraction
        llm_model: Optional LLM model for Crawl4AI extraction
        llm_api_token: Optional LLM API token for Crawl4AI extraction
        llm_base_url: Optional LLM base URL (for Azure routing)

    Returns:
        Dict with 'answer' and 'search_result' keys
    """
    try:
        logger.info(f"[EAGLE] Starting research for: {prompt[:100]}...")

        graph = create_eagle_graph()

        initial_state: EagleState = {
            "query": prompt,
            "template_variables": template_variables,
            "brave_api_key": brave_api_key,
            "crawl4ai_base_url": crawl4ai_base_url,
            "llm_provider": llm_provider,
            "llm_model": llm_model,
            "llm_api_token": llm_api_token,
            "llm_base_url": llm_base_url,
            "search_results": [],
            "scraped_pages": [],
            "research_notes": "",
            "final_answer": "",
            "sources": [],
            "error": None,
            "answer_found": False,
            "searches_performed": 0,
            "urls_scraped": 0,
        }

        final_state = await graph.ainvoke(initial_state)

        sources = final_state.get("sources", [])
        if not sources and final_state.get("search_results"):
            sources = [
                {"title": r.get("title", ""), "url": r.get("url", "")}
                for r in final_state.get("search_results", [])[:3]
            ]

        return {
            "answer": final_state.get("final_answer", "No answer found"),
            "search_result": {"results": sources},
        }

    except Exception as e:
        logger.error(f"[EAGLE] Research failed: {e}")
        return {
            "answer": f"Research failed: {str(e)}",
            "search_result": {"results": []},
        }


# ========================================
# Example Usage
# ========================================

if __name__ == "__main__":
    import os
    from dotenv import load_dotenv

    load_dotenv()

    async def test_eagle():
        brave_key = os.getenv("BRAVE_SEARCH_API_KEY", "")
        crawl4ai_url = os.getenv("CRAWL4AI_BASE_URL", "http://localhost:11235")

        if not brave_key:
            print("BRAVE_SEARCH_API_KEY not set")
            return

        test_queries = [
            "What are the main features of Crawl4AI?",
            "Who founded OpenAI and when?",
        ]

        for query in test_queries[:1]:
            print(f"\n{'='*60}")
            print(f"Research Query: {query}")
            print("=" * 60)

            result = await eagle_research(
                prompt=query,
                template_variables={},
                brave_api_key=brave_key,
                crawl4ai_base_url=crawl4ai_url,
            )

            print(f"\nAnswer: {result['answer']}")
            print("\nSources:")
            for source in result["search_result"]["results"]:
                print(f"  - {source.get('title', 'Unknown')}: {source.get('url', '')}")

    asyncio.run(test_eagle())
