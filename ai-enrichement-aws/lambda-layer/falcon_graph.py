"""
Falcon Research Agent - Single-agent LangGraph implementation using Tavily Search

This is a simpler alternative to Raven that uses Tavily search instead of Exa.
It uses a single agent that performs research and returns an answer with sources.

Key differences from Raven:
- Single agent architecture (no separate extraction agent)
- Uses Tavily API for web search
- Simpler workflow with direct answer generation
- System API key only (no user API key support for Tavily)

Architecture:
- One agent: research_agent (searches and answers in one step)
- Uses Tavily's built-in answer generation capability
- Returns structured output with answer and sources
"""

import logging
from typing import TypedDict, Dict, Any, List, Annotated
from datetime import datetime

from pydantic import BaseModel, Field
from pydantic_ai import Agent, RunContext
from pydantic_ai.models import KnownModelName

from langgraph.graph import StateGraph, END
from langgraph.graph.message import add_messages

from config import config

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


# ============================================================================
# Pydantic Models for Structured Output
# ============================================================================

class SearchSource(BaseModel):
    """Individual search result source"""
    title: str = Field(description="Title of the source")
    url: str = Field(description="URL of the source")
    score: float = Field(default=0.0, description="Relevance score")


class FalconResult(BaseModel):
    """Final research result from Falcon agent"""
    answer: str = Field(description="Comprehensive answer to the research question")
    sources: List[SearchSource] = Field(
        default_factory=list,
        description="List of sources used in the research"
    )


# ============================================================================
# LangGraph State
# ============================================================================

class FalconState(TypedDict):
    """State for Falcon research workflow"""
    messages: Annotated[list, add_messages]
    prompt: str
    template_variables: Dict[str, Any]
    answer: str
    sources: List[Dict[str, str]]
    iterations: int
    error: str


# ============================================================================
# Pydantic AI Agent with Tavily Search Tool
# ============================================================================

def create_falcon_agent(tavily_client) -> Agent:
    """
    Create Falcon research agent with Tavily search capability
    
    Args:
        tavily_client: Tavily client instance for web search
        
    Returns:
        Configured Pydantic AI agent
    """
    
    # Get model configuration
    model_name = config.get_pydantic_ai_model("default")
    
    logger.info(f"Creating Falcon agent with model: {model_name}")
    
    # Create agent with Tavily search tool
    agent = Agent(
        model_name,
        system_prompt="""You are Falcon, an expert research assistant that provides comprehensive, 
accurate answers based on web research using Tavily search.

Your role:
1. Perform web searches to gather information
2. Synthesize information from multiple sources
3. Provide clear, well-structured answers
4. Cite your sources

Guidelines:
- Use the search_tavily tool to find relevant information
- Perform multiple searches if needed to get comprehensive coverage
- Synthesize information from multiple sources into a coherent answer
- Be factual and cite reliable sources
- If information is uncertain or conflicting, acknowledge this
- Keep answers focused and relevant to the query

IMPORTANT: If you could not fulfill the request for any reason (no relevant information found, search failed, insufficient data, etc.), prefix your answer with 🔴 followed by a space.""",
        result_type=FalconResult,
        retries=2
    )
    
    # Add Tavily search tool
    @agent.tool
    async def search_tavily(
        ctx: RunContext,
        query: str
    ) -> Dict[str, Any]:
        """
        Search the web using Tavily API for up-to-date information.
        
        Args:
            query: Search query to find relevant information
            
        Returns:
            Dictionary with answer and search results
        """
        try:
            logger.info(f"[FALCON] Tavily search: {query}")
            
            # Perform Tavily search with answer generation
            response = tavily_client.search(
                query=query,
                search_depth="advanced",  # Use advanced search for better quality
                max_results=5,  # Get top 5 results
                include_answer=True,  # Get Tavily's generated answer
                include_raw_content=False,  # Don't need full content
                topic="general"  # General topic
            )
            
            # Extract results
            results = []
            for result in response.get('results', []):
                results.append({
                    'title': result.get('title', 'Untitled'),
                    'url': result.get('url', ''),
                    'content': result.get('content', ''),
                    'score': result.get('score', 0.0)
                })
            
            search_result = {
                'query': query,
                'answer': response.get('answer', ''),  # Tavily's generated answer
                'results': results,
                'result_count': len(results)
            }
            
            logger.info(f"[FALCON] Found {len(results)} results for: {query}")
            
            return search_result
            
        except Exception as e:
            logger.error(f"[FALCON] Tavily search error: {e}")
            return {
                'query': query,
                'answer': '',
                'results': [],
                'error': str(e)
            }
    
    return agent


# ============================================================================
# LangGraph Nodes
# ============================================================================

async def research_node(state: FalconState) -> FalconState:
    """
    Single research node that performs search and generates answer
    
    This is simpler than Raven's two-stage approach. The agent:
    1. Performs web searches using Tavily
    2. Synthesizes information from results
    3. Generates a comprehensive answer with sources
    """
    
    try:
        logger.info("[FALCON] Starting research node")
        
        # Get Tavily client from deps (will be passed in run_falcon_research)
        tavily_client = state.get('tavily_client')
        if not tavily_client:
            raise ValueError("Tavily client not provided in state")
        
        # Create agent
        agent = create_falcon_agent(tavily_client)
        
        # Prepare prompt with template variables
        prompt = state['prompt']
        template_vars = state.get('template_variables', {})
        
        # Format prompt with template variables
        formatted_prompt = prompt
        for key, value in template_vars.items():
            placeholder = f"{{{{{key}}}}}"
            formatted_prompt = formatted_prompt.replace(placeholder, str(value))
        
        logger.info(f"[FALCON] Researching: {formatted_prompt[:100]}...")
        
        # Run agent
        result = await agent.run(formatted_prompt)
        
        # Extract data from result
        falcon_result: FalconResult = result.data
        
        # Convert sources to dict format
        sources = [
            {
                'title': source.title,
                'url': source.url,
                'score': source.score
            }
            for source in falcon_result.sources
        ]
        
        logger.info(f"[FALCON] Research complete - {len(sources)} sources")
        
        # Update state
        state['answer'] = falcon_result.answer
        state['sources'] = sources
        state['iterations'] = state.get('iterations', 0) + 1
        
        return state
        
    except Exception as e:
        logger.error(f"[FALCON] Research node error: {e}")
        state['error'] = str(e)
        state['answer'] = f"Error during research: {str(e)}"
        state['sources'] = []
        return state


# ============================================================================
# Build Workflow
# ============================================================================

def build_falcon_graph() -> StateGraph:
    """
    Build Falcon research workflow graph
    
    Simple single-node workflow:
    START -> research_node -> END
    """
    
    logger.info("[FALCON] Building workflow graph")
    
    # Create workflow
    workflow = StateGraph(FalconState)
    
    # Add nodes
    workflow.add_node("research", research_node)
    
    # Define edges - simple linear flow
    workflow.set_entry_point("research")
    workflow.add_edge("research", END)
    
    # Compile graph
    graph = workflow.compile()
    
    logger.info("[FALCON] Workflow graph compiled")
    
    return graph


# ============================================================================
# Main Entry Point
# ============================================================================

async def falcon_research_with_graph(
    prompt: str,
    template_variables: Dict[str, Any] = None,
    tavily_client = None,
    llm_provider: str = None  # Kept for compatibility, but not used (system key only)
) -> Dict[str, Any]:
    """
    Execute Falcon research using LangGraph workflow
    
    Args:
        prompt: Research prompt/question
        template_variables: Dictionary of template variable values
        tavily_client: Tavily client instance (system API key)
        llm_provider: Ignored (kept for API compatibility)
        
    Returns:
        Dictionary with:
            - answer: Research answer
            - search_result: Dict with results array containing title/url pairs
    """
    
    if not tavily_client:
        raise ValueError("Tavily client is required for Falcon research")
    
    logger.info(f"[FALCON] Starting research workflow")
    logger.info(f"[FALCON] Prompt: {prompt[:100]}...")
    
    start_time = datetime.now()
    
    try:
        # Build graph
        graph = build_falcon_graph()
        
        # Initialize state
        initial_state: FalconState = {
            'messages': [],
            'prompt': prompt,
            'template_variables': template_variables or {},
            'answer': '',
            'sources': [],
            'iterations': 0,
            'error': '',
            'tavily_client': tavily_client  # Pass client in state
        }
        
        # Run graph
        final_state = await graph.ainvoke(initial_state)
        
        # Extract results
        answer = final_state.get('answer', '')
        sources = final_state.get('sources', [])
        error = final_state.get('error', '')
        
        duration = (datetime.now() - start_time).total_seconds()
        
        if error:
            logger.error(f"[FALCON] Research failed: {error}")
        else:
            logger.info(f"[FALCON] Research complete in {duration:.2f}s - {len(sources)} sources")
        
        # Format result to match expected output structure
        # (same as Raven for consistency)
        result = {
            'answer': answer,
            'search_result': {
                'results': [
                    {
                        'title': source['title'],
                        'url': source['url'],
                        'score': source.get('score', 0.0)  # Include relevance score
                    }
                    for source in sources
                ]
            }
        }
        
        return result
        
    except Exception as e:
        logger.error(f"[FALCON] Workflow execution error: {e}")
        return {
            'answer': f"Error: {str(e)}",
            'search_result': {'results': []}
        }


# ============================================================================
# Standalone Test Function
# ============================================================================

async def test_falcon():
    """Test Falcon research with a sample query"""
    
    import os
    from tavily import AsyncTavilyClient
    
    # Initialize Tavily client
    tavily_api_key = os.getenv('TAVILY_API_KEY')
    if not tavily_api_key:
        print("ERROR: TAVILY_API_KEY environment variable not set")
        return
    
    tavily_client = AsyncTavilyClient(api_key=tavily_api_key)
    
    # Test research
    result = await falcon_research_with_graph(
        prompt="What are the latest developments in AI agents and autonomous systems in 2024?",
        template_variables={},
        tavily_client=tavily_client
    )
    
    print("\n" + "="*80)
    print("FALCON RESEARCH RESULT")
    print("="*80)
    print(f"\nAnswer:\n{result['answer']}\n")
    print(f"Sources ({len(result['search_result']['results'])}):")
    for i, source in enumerate(result['search_result']['results'], 1):
        print(f"{i}. {source['title']} (score: {source.get('score', 0.0):.2f})")
        print(f"   {source['url']}\n")


if __name__ == "__main__":
    import asyncio
    asyncio.run(test_falcon())
