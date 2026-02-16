"""
Hawk Research Agent - Claygent-style two-agent architecture using Pydantic AI and LangGraph
Uses Tavily API for both web search (with inline page content) and URL extraction
Designed for efficient research with early-stop when answer is found
"""

import asyncio
import logging
from typing import Dict, List, Any, Optional, TypedDict
from dataclasses import dataclass, field

from pydantic import BaseModel, Field
from pydantic_ai import Agent, RunContext
from langgraph.graph import StateGraph, END, START

# Import configuration
from config import config

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


# ----------------------------------------
# Constants - Limits
# ----------------------------------------
MAX_SEARCH_QUERIES = 9    # 3 per round × 3 rounds
MAX_EXTRACT_URLS = 18     # 6 per round × 3 rounds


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

class HawkState(TypedDict):
    """State for the Hawk research workflow"""
    query: str
    template_variables: Dict[str, str]
    tavily_client: Any  # AsyncTavilyClient instance
    search_results: List[Dict[str, Any]]
    scraped_pages: List[Dict[str, Any]]
    research_notes: str
    final_answer: str
    sources: List[Dict[str, str]]
    error: Optional[str]
    answer_found: bool
    searches_performed: int
    urls_extracted: int


class HawkResult(BaseModel):
    """Structured output from the extraction agent"""
    answer: str = Field(description="The concise answer to the research question")
    confidence: float = Field(description="Confidence score from 0 to 1", ge=0, le=1)
    sources: List[Dict[str, str]] = Field(description="List of sources used")
    reasoning: str = Field(description="Brief explanation of the reasoning")


@dataclass
class HawkDependencies:
    """Dependencies for the Hawk research agent"""
    tavily_client: Any  # AsyncTavilyClient
    query: str
    template_variables: Dict[str, str]
    max_searches: int = MAX_SEARCH_QUERIES
    max_extracts: int = MAX_EXTRACT_URLS
    search_results: List[Dict[str, Any]] = field(default_factory=list)
    scraped_pages: List[Dict[str, Any]] = field(default_factory=list)
    searches_performed: int = 0
    urls_extracted: int = 0
    answer_found: bool = False


# ========================================
# Pydantic AI Agents - Created dynamically at runtime
# ========================================

RESEARCH_SYSTEM_PROMPT = """You are Hawk, an AI research agent. You act like a human research assistant — you browse the web, read pages, and find specific data points to answer questions.

## YOUR TOOLS

1. **tavily_search(query)** — Search the web. Returns results WITH full page content already included in raw_content. This is your primary tool.
2. **tavily_extract(urls)** — Scrape specific URLs for their full content. Use when you find a promising URL mentioned in page content that wasn't in your search results.

## HOW TO THINK

For each research question, reason step by step:

1. **Understand the ask**: What specific data point(s) are being requested? Is it a yes/no, a number, a name, a date, a description, or a URL?
2. **Plan your search**: What would a human researcher Google first? Think about which websites are most likely to have this information.
3. **Search strategically**: Start with the most direct query. Read the full page content returned — don't just skim snippets.
4. **Evaluate**: Did you find the answer? If partial, what's missing? What new terms, names, or details did you discover that could refine your next search?
5. **Refine or conclude**: Either search again with better queries informed by what you learned, or compile your answer.

## SEARCH STRATEGY

- **Start specific, then broaden**: Try the most direct query first. If "Acme Corp pricing plans" fails, try "Acme Corp how much does it cost" or "Acme Corp pricing site:acme.com".
- **Diversify sources**: Don't rely on just the company's own website. Check news articles, Crunchbase, LinkedIn, G2, Glassdoor, SEC filings, press releases, industry databases, YC directory, ProductHunt — wherever the specific data point is most likely to live.
- **Use discovered details**: If your first search reveals that the CEO is "Jane Doe", use that name in follow-up searches. If you learn the company was formerly called "Beta Inc", search for that too.
- **Binary search content**: When a page is long, identify which section likely has your answer (footer for compliance info, /pricing for costs, /about for founding date, /careers for hiring status).
- **Cross-verify**: When possible, confirm facts from 2+ independent sources before reporting them.

## LIMITS

- Maximum **9 searches** and **18 URL extractions**
- **Stop early** when you have a confident answer — don't waste searches
- **Exhaust your tools** before concluding "not found" — if you're about to say you couldn't find something, make sure you've actually tried hard enough

## OUTPUT

After researching, provide a clear summary of your findings:
- Lead with the direct answer to the question
- Include specific facts: names, numbers, dates, amounts, URLs
- Note which sources confirmed each fact
- If the information is uncertain or conflicting, say so explicitly
- If you truly could not find the answer despite thorough searching, explain what you tried

## EXAMPLES

**Question**: "Does Stripe offer SOC-2 compliance?"
→ Search: "Stripe SOC 2 compliance certification"
→ Found on Stripe's security page: Yes, SOC 2 Type II certified
→ Cross-verified on compliance databases
→ Answer: "Yes, Stripe is SOC 2 Type II certified. Source: stripe.com/docs/security"

**Question**: "Is {{Company}} currently hiring for engineering roles?"
→ Search: "{company_name} engineering jobs open positions"
→ Check company careers page via tavily_extract if not in search results
→ Check LinkedIn jobs for the company
→ Answer: "Yes, they have 12 open engineering positions including 3 Senior Backend roles. Source: careers.company.com, linkedin.com/company/..."

**Question**: "What is {{Person}}'s current role and how long have they been there?"
→ Search: "{person_name} current position LinkedIn"
→ Read LinkedIn profile content from search results
→ Answer: "Jane Doe is VP of Engineering at Acme Corp since March 2023 (2+ years). Source: linkedin.com/in/janedoe"
"""


def create_research_agent(model):
    """Factory function to create research agent with dynamic model."""
    agent = Agent(
        model,
        deps_type=HawkDependencies,
        system_prompt=RESEARCH_SYSTEM_PROMPT
    )

    # Register tools on the dynamically created agent
    @agent.tool
    async def tavily_search(ctx: RunContext[HawkDependencies], query: str) -> str:
        """Search the web using Tavily. Returns search results with full page content included."""
        return await _tavily_search_impl(ctx, query)

    @agent.tool
    async def tavily_extract(ctx: RunContext[HawkDependencies], urls: List[str]) -> str:
        """Extract content from specific URLs using Tavily. Use for URLs found in search results that need deeper content."""
        return await _tavily_extract_impl(ctx, urls)

    return agent


async def _tavily_search_impl(ctx: RunContext[HawkDependencies], query: str) -> str:
    """
    Search the web using Tavily API.
    Returns search results with full page content (raw_content) included.
    """
    deps = ctx.deps

    if deps.searches_performed >= deps.max_searches:
        return f"Search limit reached ({deps.max_searches} searches). Analyze existing results."

    try:
        logger.info(f"[HAWK] tavily_search called with query: '{query}'")

        response = await deps.tavily_client.search(
            query=query,
            search_depth="advanced",
            max_results=5,
            include_raw_content="markdown",
            include_answer=True,
            topic="general",
        )

        results = response.get("results", [])
        if not results:
            logger.warning(f"[HAWK] No search results for query: {query}")
            return "No search results found for this query."

        formatted_results = []
        for i, r in enumerate(results, 1):
            title = r.get("title", "No title")
            url = r.get("url", "")
            content = r.get("content", "")[:300]
            raw_content = r.get("raw_content", "")

            # Store in deps for later use
            deps.search_results.append({
                "title": title,
                "url": url,
                "description": content,
                "query": query,
            })

            # Format for agent: include truncated raw_content if available
            entry = f"{i}. {title}\n   URL: {url}\n   Snippet: {content}"
            if raw_content:
                truncated = raw_content[:3000]
                entry += f"\n   Full Content:\n{truncated}"
                # Also store as scraped page (since we got full content)
                deps.scraped_pages.append({
                    "url": url,
                    "content": raw_content[:8000],
                    "success": True,
                })
            formatted_results.append(entry)

        # Include Tavily's answer as a quick reference
        tavily_answer = response.get("answer", "")
        output = ""
        if tavily_answer:
            output = f"Quick Answer: {tavily_answer}\n\n"
        output += "\n\n---\n\n".join(formatted_results)

        deps.searches_performed += 1
        logger.info(f"[HAWK] tavily_search returned {len(results)} results (searches_performed={deps.searches_performed})")
        return output

    except Exception as e:
        logger.error(f"[HAWK] Tavily search error: {e}")
        return f"Search failed: {str(e)}"


async def _tavily_extract_impl(ctx: RunContext[HawkDependencies], urls: List[str]) -> str:
    """
    Extract content from specific URLs using Tavily Extract API.
    Use for URLs discovered in search results or page content that need deeper extraction.
    """
    deps = ctx.deps

    remaining_quota = deps.max_extracts - deps.urls_extracted
    if remaining_quota <= 0:
        return f"Extract limit reached ({deps.max_extracts} URLs). Analyze existing content."

    urls_to_extract = urls[:remaining_quota]
    if not urls_to_extract:
        return "No URLs provided to extract."

    # Tavily extract supports up to 20 URLs per call
    urls_to_extract = urls_to_extract[:20]

    try:
        logger.info(f"[HAWK] tavily_extract called with {len(urls_to_extract)} URLs")

        response = await deps.tavily_client.extract(
            urls=urls_to_extract,
            extract_depth="advanced",
        )

        results = response.get("results", [])
        formatted_content = []

        for r in results:
            url = r.get("url", "unknown")
            raw_content = r.get("raw_content", "")

            if not raw_content:
                formatted_content.append(f"URL: {url}\nNo content extracted")
                continue

            content_truncated = raw_content[:4000]
            formatted_content.append(f"URL: {url}\nContent:\n{content_truncated}")

            deps.scraped_pages.append({
                "url": url,
                "content": raw_content[:8000],
                "success": True,
            })
            deps.urls_extracted += 1

        # Handle failed URLs
        failed = response.get("failed_results", [])
        for f_result in failed:
            url = f_result.get("url", "unknown")
            error = f_result.get("error", "Unknown error")
            formatted_content.append(f"URL: {url}\nError: {error}")

        output = "\n\n---\n\n".join(formatted_content)
        logger.info(f"[HAWK] tavily_extract extracted {len(results)} pages (urls_extracted={deps.urls_extracted})")
        return output

    except Exception as e:
        logger.error(f"[HAWK] Tavily extract error: {e}")
        return f"Extraction failed: {str(e)}"


EXTRACTION_SYSTEM_PROMPT = """You are an expert data extraction agent. Your job is to take raw research notes and produce a clean, precise answer.

## RULES

1. **Lead with the answer** — The first sentence should directly answer the question. No preamble.
2. **Be specific** — Prefer "raised $4.2M in seed funding in March 2024" over "raised funding recently".
3. **Facts only** — Only include information that appears in the provided research content. Never infer or guess.
4. **Source attribution** — Note which URL(s) confirmed each key fact.
5. **Handle uncertainty** — If sources conflict, say so. If data is partial, say what's known and what isn't.
6. **Concise** — Keep answers to 1-3 sentences for simple questions. Use more only when the question asks for details.

## CONFIDENCE SCORING

- **0.9-1.0**: Multiple sources confirm the same fact
- **0.7-0.8**: Single reliable source confirms the fact
- **0.4-0.6**: Information found but incomplete or from weak sources
- **0.1-0.3**: Very little relevant information found
- **0.0**: No relevant information found at all

## FAILURE PREFIX

If you could not fulfill the request (no information found, research failed, insufficient data), prefix your answer with 🔴 followed by a space.
"""


def create_extraction_agent(model):
    """Factory function to create extraction agent with dynamic model."""
    return Agent(
        model,
        output_type=HawkResult,
        system_prompt=EXTRACTION_SYSTEM_PROMPT
    )


# ========================================
# LangGraph Workflow
# ========================================

async def research_node(state: HawkState) -> HawkState:
    """Research node that uses the research agent to gather information via Tavily."""
    try:
        deps = HawkDependencies(
            tavily_client=state.get("tavily_client"),
            query=state["query"],
            template_variables=state.get("template_variables", {}),
            max_searches=MAX_SEARCH_QUERIES,
            max_extracts=MAX_EXTRACT_URLS,
        )

        prompt = state["query"]
        if state.get("template_variables"):
            context = "Context variables:\n"
            for key, value in state["template_variables"].items():
                context += f"- {key}: {value}\n"
            prompt = f"{context}\n\nQuestion: {prompt}"

        logger.info(f"[HAWK] Starting research with prompt: '{prompt[:200]}...'")

        # Create research agent dynamically with the correct model
        model = config.get_pydantic_ai_model("default")
        research_agent = create_research_agent(model)

        result = await research_agent.run(prompt, deps=deps)

        notes_text = getattr(result, "output", "") or ""
        logger.info(f"[HAWK] Research completed. Notes length: {len(str(notes_text))} chars")

        state["research_notes"] = str(notes_text)
        state["searches_performed"] = deps.searches_performed
        state["urls_extracted"] = deps.urls_extracted
        state["search_results"] = list(deps.search_results)
        state["scraped_pages"] = list(deps.scraped_pages)

    except Exception as e:
        logger.error(f"[HAWK] Research node error: {e}")
        state["error"] = str(e)
        state["research_notes"] = f"Research failed: {str(e)}"

    return state


async def extraction_node(state: HawkState) -> HawkState:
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

        logger.info(f"[HAWK] Starting extraction with context length: {len(context)} chars")

        # Create extraction agent dynamically with the correct model
        model = config.get_pydantic_ai_model("fast")
        extraction_agent = create_extraction_agent(model)

        result = await extraction_agent.run(context)

        if getattr(result, "output", None):
            state["final_answer"] = result.output.answer
            logger.info(f"[HAWK] Extraction completed. Confidence: {result.output.confidence}")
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
        logger.error(f"[HAWK] Extraction node error: {e}")
        state["error"] = str(e)
        state["final_answer"] = state.get("research_notes", "Extraction failed")

    return state


def create_hawk_graph():
    """Create the LangGraph workflow for Hawk research."""
    workflow = StateGraph(HawkState)

    workflow.add_node("research", research_node)
    workflow.add_node("extract", extraction_node)

    workflow.add_edge(START, "research")
    workflow.add_edge("research", "extract")
    workflow.add_edge("extract", END)

    return workflow.compile()


# ========================================
# Main Research Function
# ========================================

async def hawk_research(
    prompt: str,
    template_variables: Dict[str, str],
    tavily_client: Any,  # AsyncTavilyClient
) -> Dict[str, Any]:
    """
    Main entry point for Hawk research agent.

    Args:
        prompt: The research question
        template_variables: Template variables for context
        tavily_client: Initialized AsyncTavilyClient instance

    Returns:
        Dict with 'answer' and 'search_result' keys
    """
    try:
        logger.info(f"[HAWK] Starting research for: {prompt[:100]}...")

        graph = create_hawk_graph()

        initial_state: HawkState = {
            "query": prompt,
            "template_variables": template_variables,
            "tavily_client": tavily_client,
            "search_results": [],
            "scraped_pages": [],
            "research_notes": "",
            "final_answer": "",
            "sources": [],
            "error": None,
            "answer_found": False,
            "searches_performed": 0,
            "urls_extracted": 0,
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
        logger.error(f"[HAWK] Research failed: {e}")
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
    from tavily import AsyncTavilyClient

    load_dotenv()

    async def test_hawk():
        tavily_key = os.getenv("TAVILY_API_KEY", "")

        if not tavily_key:
            print("TAVILY_API_KEY not set")
            return

        tavily_client = AsyncTavilyClient(api_key=tavily_key)

        test_queries = [
            "What are the main features of Tavily search API?",
            "Who founded OpenAI and when?",
        ]

        for query in test_queries[:1]:
            print(f"\n{'='*60}")
            print(f"Research Query: {query}")
            print("=" * 60)

            result = await hawk_research(
                prompt=query,
                template_variables={},
                tavily_client=tavily_client,
            )

            print(f"\nAnswer: {result['answer']}")
            print("\nSources:")
            for source in result["search_result"]["results"]:
                print(f"  - {source.get('title', 'Unknown')}: {source.get('url', '')}")

    asyncio.run(test_hawk())
