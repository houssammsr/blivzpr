"""
Falcon V2 Research Agent - Direct Tavily API call without LLM processing

This is a lightweight alternative that:
- Makes a single direct call to Tavily API
- Uses Tavily's built-in answer generation
- No LLM processing required
- Fastest research option

Key differences from Falcon V1:
- No LangGraph workflow
- No Pydantic AI agents
- No LLM inference
- Just formats Tavily's raw response

Architecture:
- Direct API call to Tavily
- Returns Tavily's answer and sources as-is
- Minimal processing overhead
"""

import logging
from typing import Dict, Any, List
from datetime import datetime

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


# ============================================================================
# Helper Functions
# ============================================================================

def normalize_sources(tavily_results: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Normalize Tavily search results to consistent source format
    
    Args:
        tavily_results: Raw results from Tavily API
        
    Returns:
        List of normalized sources with title, url, and score
    """
    
    normalized = []
    seen_urls = set()
    seen_pairs = set()
    
    for result in tavily_results:
        title = result.get('title', 'Untitled').strip()
        url = result.get('url', '').strip()
        score = result.get('score', 0.0)  # Extract relevance score
        
        # Skip empty or invalid entries
        if not title or not url:
            continue
        
        # Deduplicate by URL
        if url in seen_urls:
            continue
        seen_urls.add(url)
        
        # Deduplicate by (title, url) pair
        pair = (title, url)
        if pair in seen_pairs:
            continue
        seen_pairs.add(pair)
        
        normalized.append({
            'title': title,
            'url': url,
            'score': score  # Include relevance score
        })
    
    return normalized


# ============================================================================
# Main Entry Point
# ============================================================================

async def falcon_research_v2(
    prompt: str,
    template_variables: Dict[str, Any] = None,
    tavily_client = None,
    llm_provider: str = None  # Ignored (kept for API compatibility)
) -> Dict[str, Any]:
    """
    Execute Falcon V2 research using direct Tavily API call
    
    No LLM processing - uses Tavily's built-in answer generation directly.
    
    Args:
        prompt: Research prompt/question
        template_variables: Dictionary of template variable values
        tavily_client: Tavily client instance (system API key)
        llm_provider: Ignored (kept for API compatibility)
        
    Returns:
        Dictionary with:
            - answer: Research answer from Tavily
            - search_result: Dict with results array containing title/url pairs
    """
    
    if not tavily_client:
        raise ValueError("Tavily client is required for Falcon V2 research")
    
    logger.info(f"[FALCON V2] Starting direct Tavily research")
    logger.info(f"[FALCON V2] Prompt: {prompt[:100]}...")
    
    start_time = datetime.now()
    
    try:
        # Format prompt with template variables
        formatted_prompt = prompt
        if template_variables:
            for key, value in template_variables.items():
                placeholder = f"{{{{{key}}}}}"
                formatted_prompt = formatted_prompt.replace(placeholder, str(value))
        
        logger.info(f"[FALCON V2] Executing Tavily search: {formatted_prompt[:100]}...")
        
        # Make direct Tavily API call (MUST await async search)
        response = await tavily_client.search(
            query=formatted_prompt,
            search_depth="advanced",  # Use advanced search for better quality
            max_results=5,  # Get top 5 results
            include_answer=True,  # Get Tavily's generated answer
            include_raw_content=False,  # Don't need full content
            topic="general"  # General topic
        )
        
        # Extract answer from Tavily
        answer = response.get('answer', '')
        
        # If Tavily didn't generate an answer, create a fallback
        if not answer:
            results = response.get('results', [])
            if results:
                # Fallback: concatenate snippets from top results
                snippets = []
                for i, result in enumerate(results[:3], 1):
                    content = result.get('content', '')
                    if content:
                        snippets.append(f"{i}. {content[:200]}...")
                
                if snippets:
                    answer = "Based on search results:\n\n" + "\n\n".join(snippets)
                else:
                    answer = "No relevant information found."
            else:
                answer = "No results found for this query."
        
        # Normalize sources
        raw_results = response.get('results', [])
        normalized_sources = normalize_sources(raw_results)
        
        duration = (datetime.now() - start_time).total_seconds()
        
        logger.info(
            f"[FALCON V2] Research complete in {duration:.2f}s - "
            f"{len(normalized_sources)} sources"
        )
        
        # Format result to match expected output structure
        result = {
            'answer': answer,
            'search_result': {
                'results': normalized_sources
            }
        }
        
        return result
        
    except Exception as e:
        logger.error(f"[FALCON V2] Research error: {e}")
        
        # Return error response
        return {
            'answer': f"Error during research: {str(e)}",
            'search_result': {'results': []}
        }


# ============================================================================
# Alias for backward compatibility
# ============================================================================

# Provide same function name as V1 for drop-in replacement
falcon_research_with_graph = falcon_research_v2


# ============================================================================
# Standalone Test Function
# ============================================================================

async def test_falcon_v2():
    """Test Falcon V2 research with a sample query"""
    
    import os
    from tavily import AsyncTavilyClient
    
    # Initialize Tavily client
    tavily_api_key = os.getenv('TAVILY_API_KEY')
    if not tavily_api_key:
        print("ERROR: TAVILY_API_KEY environment variable not set")
        return
    
    tavily_client = AsyncTavilyClient(api_key=tavily_api_key)
    
    # Test research
    result = await falcon_research_v2(
        prompt="What are the latest developments in AI agents and autonomous systems in 2024?",
        template_variables={},
        tavily_client=tavily_client
    )
    
    print("\n" + "="*80)
    print("FALCON V2 RESEARCH RESULT (Direct Tavily API - No LLM)")
    print("="*80)
    print(f"\nAnswer:\n{result['answer']}\n")
    print(f"Sources ({len(result['search_result']['results'])}):")
    for i, source in enumerate(result['search_result']['results'], 1):
        print(f"{i}. {source['title']} (score: {source.get('score', 0.0):.2f})")
        print(f"   {source['url']}\n")


if __name__ == "__main__":
    import asyncio
    asyncio.run(test_falcon_v2())
