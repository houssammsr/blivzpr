"""
Raven Research Agent - Two-agent architecture using Pydantic AI and LangGraph
Inspired by Claygent's capabilities for dynamic web research and data extraction
"""

import asyncio
import logging
from typing import Dict, List, Any, Optional, Literal, TypedDict
from dataclasses import dataclass, field
from datetime import datetime

from pydantic import BaseModel, Field
from pydantic_ai import Agent, RunContext, Tool
from langgraph.graph import StateGraph, END, START
from exa_py import Exa
import json

# Import configuration
from config import config

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# ----------------------------------------
# Helper: Normalize sources to {title, url}
# ----------------------------------------
def _normalize_sources(raw_sources: List[Any]) -> List[Dict[str, str]]:
    """Coerce a list of mixed-shaped sources into a canonical list of {title, url} dicts.
    - Accepts dicts with varied keys (title/name/label/page_title and url/link/href/source_url/page_url)
    - Accepts strings (URL or title)
    - Deduplicates by URL primarily, then by (title, url)
    """
    normalized: List[Dict[str, str]] = []
    seen_urls = set()
    seen_pairs = set()

    for s in raw_sources or []:
        title = ""
        url = ""

        if isinstance(s, dict):
            title = s.get("title") or s.get("name") or s.get("label") or s.get("page_title") or s.get("source") or ""
            url = s.get("url") or s.get("link") or s.get("href") or s.get("source_url") or s.get("page_url") or ""
        elif isinstance(s, str):
            if s.startswith("http://") or s.startswith("https://"):
                url = s
                title = ""
            else:
                title = s
                url = ""
        else:
            continue

        # Ensure strings
        title = str(title) if title is not None else ""
        url = str(url) if url is not None else ""

        # Fallbacks
        if not title and url:
            title = url
        if not title:
            title = "Source"

        # Deduplicate
        if url:
            if url in seen_urls:
                continue
            seen_urls.add(url)

        pair = (title, url)
        if pair in seen_pairs:
            continue
        seen_pairs.add(pair)

        normalized.append({"title": title, "url": url})

    return normalized

# ========================================
# State and Data Models
# ========================================

class ResearchState(TypedDict):
    """State for the research workflow"""
    query: str  # The research question/prompt
    template_variables: Dict[str, str]  # Variables used in the prompt template
    exa_client: Any  # Exa client instance for web search
    search_results: List[Dict[str, Any]]  # Raw search results from Exa
    content_pages: List[Dict[str, Any]]  # Full content from specific pages
    research_notes: str  # Notes from research agent
    final_answer: str  # Final structured answer
    sources: List[Dict[str, str]]  # Sources with title and URL
    error: Optional[str]  # Error message if any
    max_searches: int  # Maximum number of searches to perform
    max_pages: int  # Maximum number of pages to read
    searches_performed: int  # Track number of searches
    pages_read: int  # Track number of pages read


class ResearchResult(BaseModel):
    """Structured output from the extraction agent"""
    answer: str = Field(description="The concise answer to the research question")
    confidence: float = Field(description="Confidence score from 0 to 1", ge=0, le=1)
    sources: List[Dict[str, str]] = Field(description="List of sources used")
    reasoning: str = Field(description="Brief explanation of the reasoning")


@dataclass
class ResearchDependencies:
    """Dependencies for the research agent
    Also acts as a mutable store for tool outputs and counters.
    According to Pydantic AI docs, dependencies are accessed via RunContext.deps
    and can be used to share state across tools and with the caller after run().
    """
    exa_client: Exa
    query: str
    template_variables: Dict[str, str]
    max_searches: int = 3
    max_pages: int = 5
    # Mutable, collected during the run by tools
    search_results: List[Dict[str, Any]] = field(default_factory=list)
    content_pages: List[Dict[str, Any]] = field(default_factory=list)
    searches_performed: int = 0
    pages_read: int = 0


# ========================================
# Pydantic AI Agents
# ========================================

# Research Agent - Does the heavy lifting with tools
research_agent = Agent(
    config.get_pydantic_ai_model("default"),  # Dynamic model from config
    deps_type=ResearchDependencies,
    system_prompt="""You are Raven, an expert web research agent similar to Claygent.
Your job is to find accurate, up-to-date information to answer research questions.

You have access to two tools:
1. search_web: Search for information on the web
2. get_page_content: Get the full content of a specific webpage

Guidelines:
- Be strategic about your searches. Use the MINIMUM number of tool calls to answer accurately.
- Avoid overusing tools. Stop when you have enough evidence.
- If the query mentions a specific website/domain, prioritize getting content from there.
"""
)

@research_agent.tool
async def search_web(ctx: RunContext[ResearchDependencies], query: str) -> str:
    """
    Search the web for information using Exa.
    Returns a list of relevant results with titles, URLs, and snippets.
    """
    deps = ctx.deps
    
    # Check if we've hit the search limit (use dependencies as shared state per docs)
    searches_performed = getattr(deps, 'searches_performed', 0)
    if searches_performed >= deps.max_searches:
        return f"Search limit reached ({deps.max_searches} searches). Please analyze existing results."
    
    try:
        logger.info(f"[RAVEN TOOL] search_web called with query: '{query}'")
        
        # Check if exa_client is available
        if not deps.exa_client:
            logger.error(f"[RAVEN] No Exa client available for search")
            return "Search unavailable: No Exa client configured"
        
        # Use Exa's neural search for better results
        results = await asyncio.to_thread(
            deps.exa_client.search,
            query,
            num_results=5,
            type="neural",
            use_autoprompt=True
        )
        
        # Check if results are valid
        if not results or not hasattr(results, 'results') or not results.results:
            logger.warning(f"[RAVEN] No search results returned for query: {query}")
            return "No search results found for this query."
        
        # Format results for the agent
        formatted_results = []
        for i, result in enumerate(results.results, 1):
            # Safety check for individual result objects
            if result is None:
                continue
                
            # Safely extract result attributes
            title = getattr(result, 'title', 'No title available')
            url = getattr(result, 'url', 'No URL available')
            text_snippet = getattr(result, 'text', getattr(result, 'extract', 'No snippet available'))
            
            # Truncate snippet safely
            if text_snippet and len(text_snippet) > 200:
                text_snippet = text_snippet[:200] + "..."
            
            formatted_results.append(
                f"{i}. {title}\n"
                f"   URL: {url}\n"
                f"   Snippet: {text_snippet}"
            )
        
        # Store results via dependencies (shared run context)
        deps.searches_performed = searches_performed + 1
        # Safely store results with None checks
        safe_results = []
        for r in results.results:
            if r is not None:
                safe_results.append({
                    "title": getattr(r, 'title', 'No title'),
                    "url": getattr(r, 'url', 'No URL'), 
                    "snippet": getattr(r, 'text', getattr(r, 'extract', ''))
                })
        deps.search_results.extend(safe_results)
        
        result_output = "\n\n".join(formatted_results)
        logger.info(f"[RAVEN TOOL] search_web returned {len(formatted_results)} results. Output length: {len(result_output)} chars")
        logger.debug(f"[RAVEN TOOL] search_web full output: {result_output[:500]}...")
        return result_output
        
    except Exception as e:
        logger.error(f"[RAVEN] Search error: {e}")
        return f"Search failed: {str(e)}"


@research_agent.tool
async def get_page_content(ctx: RunContext[ResearchDependencies], url: str) -> str:
    """
    Get the full content of a webpage using Exa.
    Useful for extracting detailed information from a specific page.
    """
    deps = ctx.deps
    
    # Check if we've hit the page read limit (use dependencies as shared state)
    pages_read = getattr(deps, 'pages_read', 0)
    if pages_read >= deps.max_pages:
        return f"Page read limit reached ({deps.max_pages} pages). Please analyze existing content."
    
    try:
        logger.info(f"[RAVEN TOOL] get_page_content called with url: '{url}'")
        
        # Check if exa_client is available
        if not deps.exa_client:
            logger.error(f"[RAVEN] No Exa client available for page content")
            return "Page content unavailable: No Exa client configured"
        
        # Get full page content
        result = await asyncio.to_thread(
            deps.exa_client.get_contents,
            [url],
            text=True
        )
        
        if result.results:
            content = result.results[0]
            text = getattr(content, 'text', '')
            
            # Store via dependencies
            deps.pages_read = pages_read + 1
            deps.content_pages.append({
                "url": url,
                "title": getattr(content, 'title', 'Unknown'),
                "content": text[:5000]  # Limit content size
            })
            
            # Return truncated content to avoid token limits
            result_output = f"Page Title: {getattr(content, 'title', 'Unknown')}\n\nContent:\n{text[:3000]}..."
            logger.info(f"[RAVEN TOOL] get_page_content returned content. Title: '{getattr(content, 'title', 'Unknown')}', Content length: {len(text)} chars")
            logger.debug(f"[RAVEN TOOL] get_page_content full output: {result_output[:300]}...")
            return result_output
        else:
            return "Could not retrieve page content."
            
    except Exception as e:
        logger.error(f"[RAVEN] Content retrieval error: {e}")
        return f"Failed to get page content: {str(e)}"


# Extraction Agent - Structures the research into a clean answer
extraction_agent = Agent(
    config.get_pydantic_ai_model("fast"),  # Use fast model for extraction
    output_type=ResearchResult,
    system_prompt="""You are an expert at extracting and structuring information.
Given research notes and sources, provide a clear, concise answer.

Guidelines:
- Be direct and specific in your answer
- Include only verified information
- Cite sources
- Assign confidence based on source quality and information completeness
- Keep the answer focused on what was asked

IMPORTANT: If you could not fulfill the request for any reason (no relevant information found, research failed, insufficient data, etc.), prefix your answer with 🔴 followed by a space."""
)


# ========================================
# LangGraph Workflow
# ========================================

async def research_node(state: ResearchState) -> ResearchState:
    """
    Research node that uses the research agent to gather information.
    """
    try:
        # Create dependencies
        deps = ResearchDependencies(
            exa_client=state.get('exa_client'),  # Will be injected
            query=state['query'],
            template_variables=state.get('template_variables', {}),
            max_searches=state.get('max_searches', 3),
            max_pages=state.get('max_pages', 5)
        )
        
        # Create a context-aware prompt
        prompt = state['query']
        if state.get('template_variables'):
            context = "Context variables:\n"
            for key, value in state['template_variables'].items():
                context += f"- {key}: {value}\n"
            prompt = f"{context}\n\nQuestion: {prompt}"
        
        # Log the prompt being sent to research agent
        logger.info(f"[RESEARCH AGENT] Starting research with prompt: '{prompt[:200]}...'")
        
        # Run the research agent
        result = await research_agent.run(
            prompt,
            deps=deps
        )
        
        # Log the research agent's response
        notes_text = getattr(result, 'output', None)
        if notes_text is None:
            # Fallback for older versions
            notes_text = getattr(result, 'data', '')
        logger.info(f"[RESEARCH AGENT] Research completed. Response length: {len(str(notes_text))} chars")
        logger.info(f"[RESEARCH AGENT] Research notes: {str(notes_text)[:300]}...")
        
        # Update state with research notes
        state['research_notes'] = notes_text
        # Pull counters and collected data from dependencies per Pydantic AI docs
        state['searches_performed'] = getattr(deps, 'searches_performed', 0)
        state['pages_read'] = getattr(deps, 'pages_read', 0)
        
        # Extract sources from the agent's context if available
        state['search_results'] = list(getattr(deps, 'search_results', []) or [])
        state['content_pages'] = list(getattr(deps, 'content_pages', []) or [])
            
    except Exception as e:
        logger.error(f"[RAVEN] Research node error: {e}")
        state['error'] = str(e)
        state['research_notes'] = f"Research failed: {str(e)}"
    
    return state


async def extraction_node(state: ResearchState) -> ResearchState:
    """
    Extraction node that structures the research into a final answer.
    """
    try:
        # Prepare context for extraction
        context = f"""
Research Question: {state['query']}

Research Notes:
{state.get('research_notes', 'No research notes available')}

Sources Found:
"""
        # Prefer sources from pages that were actually fetched via get_page_content
        page_sources: List[Dict[str, str]] = []
        seen_urls = set()
        for page in state.get('content_pages', []):
            url = page.get('url', '')
            title = page.get('title', 'Unknown')
            if not url or url in seen_urls:
                continue
            seen_urls.add(url)
            page_sources.append({"title": title, "url": url})

        # Add content page sources to the context first
        for src in page_sources:
            context += f"- {src.get('title', 'Unknown')}: {src.get('url', '')}\n"

        # Also include search result references as backup (avoid URL duplicates)
        for result in state.get('search_results', [])[:5]:
            url = result.get('url', '')
            if url and url not in seen_urls:
                context += f"- {result.get('title', 'Unknown')}: {url}\n"
                seen_urls.add(url)
        
        # Log the context being sent to extraction agent
        logger.info(f"[EXTRACTION AGENT] Starting extraction with context length: {len(context)} chars")
        logger.info(f"[EXTRACTION AGENT] Context preview: {context[:400]}...")
        
        # Run extraction agent
        result = await extraction_agent.run(context)
        
        # Log the extraction agent's response
        if getattr(result, 'output', None):
            logger.info(f"[EXTRACTION AGENT] Extraction completed successfully")
            logger.info(f"[EXTRACTION AGENT] Final answer: {result.output.answer[:200]}...")
            logger.info(f"[EXTRACTION AGENT] Confidence: {result.output.confidence}")
            logger.info(f"[EXTRACTION AGENT] Sources count: {len(result.output.sources)}")
            logger.info(f"[EXTRACTION AGENT] Reasoning: {result.output.reasoning[:200]}...")
        else:
            logger.warning(f"[EXTRACTION AGENT] No structured result returned")
        
        # Update state with structured result
        if getattr(result, 'output', None):
            state['final_answer'] = result.output.answer
        else:
            state['final_answer'] = state.get('research_notes', 'No answer available')

        # Set sources with priority:
        # 1) content_pages (URLs + titles from get_page_content calls)
        # 2) extraction agent's structured sources
        # 3) fallback to search_results (top 3)
        if page_sources:
            normalized = _normalize_sources(page_sources)
            state['sources'] = normalized
            logger.info(f"[EXTRACTION AGENT] Sources set from content_pages: {len(normalized)}")
        elif getattr(result, 'output', None) and getattr(result.output, 'sources', None):
            normalized = _normalize_sources(result.output.sources)
            state['sources'] = normalized
            logger.info(f"[EXTRACTION AGENT] Sources set from extraction output: {len(normalized)}")
        else:
            fallback_sources = [
                {"title": r.get('title', ''), "url": r.get('url', '')}
                for r in state.get('search_results', [])[:3]
            ]
            normalized = _normalize_sources(fallback_sources)
            state['sources'] = normalized
            logger.info(f"[EXTRACTION AGENT] Sources set from search_results fallback: {len(normalized)}")
            
    except Exception as e:
        logger.error(f"[RAVEN] Extraction node error: {e}")
        state['error'] = str(e)
        state['final_answer'] = state.get('research_notes', 'Extraction failed')
    
    return state


def should_continue_research(state: ResearchState) -> Literal["extract", "research"]:
    """
    Decide whether to continue researching or move to extraction.
    """
    # If we have an error, go to extraction
    if state.get('error'):
        return "extract"
    
    # If we have sufficient research notes, extract
    if state.get('research_notes') and len(state.get('research_notes', '')) > 100:
        return "extract"
    
    # If we've hit limits, extract what we have
    if state.get('searches_performed', 0) >= state.get('max_searches', 3):
        return "extract"
    
    # Otherwise, continue researching
    return "research"


# Build the graph
def create_research_graph():
    """
    Create the LangGraph workflow for research.
    """
    workflow = StateGraph(ResearchState)
    
    # Add nodes
    workflow.add_node("research", research_node)
    workflow.add_node("extract", extraction_node)
    
    # Add edges
    workflow.add_edge(START, "research")
    workflow.add_conditional_edges(
        "research",
        should_continue_research,
        {
            "research": "research",  # Loop back for more research
            "extract": "extract"      # Move to extraction
        }
    )
    workflow.add_edge("extract", END)
    
    # Compile the graph
    return workflow.compile()


# ========================================
# Main Research Function
# ========================================

async def raven_research_with_graph(
    prompt: str,
    template_variables: Dict[str, str],
    exa_client: Exa,
    llm_provider: Any  # Not used here, we use Gemini directly
) -> Dict[str, Any]:
    """
    Main entry point for Raven research agent.
    Compatible with the existing enrichment pipeline.
    
    Args:
        prompt: The research question (already resolved from template)
        template_variables: Original template variables for context
        exa_client: Initialized Exa client
        llm_provider: LLM provider (not used, we use Gemini)
    
    Returns:
        Dict with 'answer' and 'search_result' keys
    """
    try:
        logger.info(f"[RAVEN] Starting research for: {prompt[:100]}...")
        
        # Create the research graph
        graph = create_research_graph()
        
        # Initialize state
        initial_state = {
            "query": prompt,
            "template_variables": template_variables,
            "exa_client": exa_client,
            "search_results": [],
            "content_pages": [],
            "research_notes": "",
            "final_answer": "",
            "sources": [],
            "error": None,
            "max_searches": 3,
            "max_pages": 5,
            "searches_performed": 0,
            "pages_read": 0
        }
        
        # Run the graph
        final_state = await graph.ainvoke(initial_state)
        
        # Format the response
        sources = final_state.get('sources', [])
        if not sources and final_state.get('search_results'):
            # Fallback to search results if no sources extracted
            sources = [
                {"title": r.get('title', ''), "url": r.get('url', '')}
                for r in final_state.get('search_results', [])[:3]
            ]
        
        return {
            "answer": final_state.get('final_answer', 'No answer found'),
            "search_result": {
                "results": sources
            }
        }
        
    except Exception as e:
        logger.error(f"[RAVEN] Research failed: {e}")
        return {
            "answer": f"Research failed: {str(e)}",
            "search_result": {"results": []}
        }


# ========================================
# Example Usage
# ========================================

if __name__ == "__main__":
    import os
    from dotenv import load_dotenv
    
    load_dotenv()
    
    async def test_research():
        # Initialize Exa client
        exa_client = Exa(api_key=os.getenv("EXA_API_KEY"))
        
        # Test queries similar to Claygent examples
        test_queries = [
            "Is OpenAI currently hiring for machine learning engineers?",
            "What was the topic of Anthropic's most recent blog post?",
            "Does Stripe's website mention CSV imports?",
            "Who are the main competitors of Notion?",
        ]
        
        for query in test_queries[:1]:  # Test one query
            print(f"\n{'='*60}")
            print(f"Research Query: {query}")
            print('='*60)
            
            result = await raven_research_with_graph(
                prompt=query,
                template_variables={},
                exa_client=exa_client,
                llm_provider=None
            )
            
            print(f"\nAnswer: {result['answer']}")
            print(f"\nSources:")
            for source in result['search_result']['results']:
                print(f"  - {source.get('title', 'Unknown')}: {source.get('url', '')}")
    
    # Run the test
    asyncio.run(test_research())
