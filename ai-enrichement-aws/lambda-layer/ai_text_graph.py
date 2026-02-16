"""
AI Text Agent - Single-agent architecture using Pydantic AI and LangGraph
Simplified version of Raven that only generates text responses without web search
"""

import asyncio
import logging
from typing import Dict, List, Any, Optional, Literal, TypedDict
from dataclasses import dataclass, field
from datetime import datetime

from pydantic import BaseModel, Field
from pydantic_ai import Agent, RunContext
from langgraph.graph import StateGraph, END, START

# Import configuration
from config import config

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# ========================================
# State and Data Models
# ========================================

class TextGenerationState(TypedDict):
    """State for the text generation workflow"""
    query: str  # The prompt/question
    template_variables: Dict[str, str]  # Variables used in the prompt template
    llm_provider: Optional[str]  # LLM provider for dynamic model creation
    llm_model: Optional[str]  # LLM model name
    llm_api_token: Optional[str]  # API token
    llm_base_url: Optional[str]  # Base URL for the API
    final_answer: str  # Final generated text
    error: Optional[str]  # Error message if any


class TextResult(BaseModel):
    """Structured output from the text generation agent"""
    answer: str = Field(description="The generated text response")
    confidence: float = Field(description="Confidence score from 0 to 1", ge=0, le=1)
    reasoning: str = Field(description="Brief explanation of the reasoning")


@dataclass
class TextDependencies:
    """Dependencies for the text generation agent"""
    query: str
    template_variables: Dict[str, str]


# ========================================
# Pydantic AI Agent - Created dynamically at runtime
# ========================================

TEXT_SYSTEM_PROMPT = """You are an expert AI assistant that generates concise, accurate text responses based on provided context and prompts.

Your job is to analyze the given information and provide a clear, direct answer to the question or prompt.

Guidelines:
- Be concise and to the point
- Base your response on the provided context variables
- If the context is insufficient, make reasonable inferences but indicate uncertainty
- Provide confident answers when the context clearly supports them
- Keep responses brief and focused on what was asked
- Assign confidence based on how well the context supports your answer

Examples:
- For "Based on {{Company Description}}, is the company B2B or B2C?": Analyze the description and classify clearly
- For "What industry is {{Company Name}} in based on {{Company Description}}?": Extract and categorize the industry
- For "Summarize {{Product Description}} in one sentence": Create a concise summary

IMPORTANT: If you could not fulfill the request for any reason (insufficient context, unclear question, missing data, etc.), prefix your answer with 🔴 followed by a space.
"""


def create_text_agent(model):
    """Factory function to create text agent with dynamic model."""
    return Agent(
        model,
        deps_type=TextDependencies,
        output_type=TextResult,
        system_prompt=TEXT_SYSTEM_PROMPT
    )


# ========================================
# LangGraph Workflow
# ========================================

async def text_generation_node(state: TextGenerationState) -> TextGenerationState:
    """
    Text generation node that uses the text agent to generate responses.
    """
    try:
        # Create dependencies
        deps = TextDependencies(
            query=state['query'],
            template_variables=state.get('template_variables', {})
        )
        
        # Create a context-aware prompt
        prompt = state['query']
        if state.get('template_variables'):
            context = "Context variables:\n"
            for key, value in state['template_variables'].items():
                context += f"- {key}: {value}\n"
            prompt = f"{context}\n\nQuestion: {prompt}"
        
        # Log the prompt being sent to text agent
        logger.info(f"[AI TEXT AGENT] Starting text generation with prompt: '{prompt[:200]}...'")
        
        # Get dynamic model from state or fall back to config
        model = config.get_pydantic_ai_model(
            "default",
            llm_provider=state.get("llm_provider"),
            llm_model=state.get("llm_model"),
            llm_api_token=state.get("llm_api_token"),
            llm_base_url=state.get("llm_base_url"),
        )
        
        # Create agent dynamically with the correct model
        text_agent = create_text_agent(model)
        
        # Run the text generation agent
        result = await text_agent.run(
            prompt,
            deps=deps
        )
        
        # Log the text agent's response
        if hasattr(result, 'output') and result.output:
            logger.info(f"[AI TEXT AGENT] Text generation completed successfully")
            logger.info(f"[AI TEXT AGENT] Generated answer: {result.output.answer[:200]}...")
            logger.info(f"[AI TEXT AGENT] Confidence: {result.output.confidence}")
            logger.info(f"[AI TEXT AGENT] Reasoning: {result.output.reasoning[:200]}...")
            
            # Update state with structured result
            state['final_answer'] = result.output.answer
        else:
            logger.warning(f"[AI TEXT AGENT] No structured result returned")
            state['final_answer'] = 'No answer generated'
            
    except Exception as e:
        logger.error(f"[AI TEXT] Text generation node error: {e}")
        state['error'] = str(e)
        state['final_answer'] = f"Text generation failed: {str(e)}"
    
    return state


# Build the graph
def create_text_generation_graph():
    """
    Create the LangGraph workflow for text generation.
    """
    workflow = StateGraph(TextGenerationState)
    
    # Add node
    workflow.add_node("generate", text_generation_node)
    
    # Add edges - simple linear flow
    workflow.add_edge(START, "generate")
    workflow.add_edge("generate", END)
    
    # Compile the graph
    return workflow.compile()


# ========================================
# Main Text Generation Function
# ========================================

async def ai_text_with_graph(
    prompt: str,
    template_variables: Dict[str, str],
    llm_provider: Optional[str] = None,
    llm_model: Optional[str] = None,
    llm_api_token: Optional[str] = None,
    llm_base_url: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Main entry point for AI text generation agent.
    Compatible with the existing enrichment pipeline.
    
    Args:
        prompt: The text generation prompt (already resolved from template)
        template_variables: Original template variables for context
        llm_provider: LLM provider for dynamic model creation
        llm_model: LLM model name
        llm_api_token: API token
        llm_base_url: Base URL for the API
    
    Returns:
        Dict with 'answer' key (no sources unlike raven)
    """
    try:
        logger.info(f"[AI TEXT] Starting text generation for: {prompt[:100]}...")
        
        # Create the text generation graph
        graph = create_text_generation_graph()
        
        # Initialize state with LLM config for dynamic model creation
        initial_state = {
            "query": prompt,
            "template_variables": template_variables,
            "llm_provider": llm_provider,
            "llm_model": llm_model,
            "llm_api_token": llm_api_token,
            "llm_base_url": llm_base_url,
            "final_answer": "",
            "error": None
        }
        
        # Run the graph
        final_state = await graph.ainvoke(initial_state)
        
        # Format the response (simple structure, no sources)
        return {
            "answer": final_state.get('final_answer', 'No answer generated')
        }
        
    except Exception as e:
        logger.error(f"[AI TEXT] Text generation failed: {e}")
        return {
            "answer": f"Text generation failed: {str(e)}"
        }


# ========================================
# Example Usage
# ========================================

if __name__ == "__main__":
    import os
    from dotenv import load_dotenv
    
    load_dotenv()
    
    async def test_text_generation():
        # Test queries
        test_queries = [
            ("Based on {{Company Description}}, is the company B2B or B2C?", {
                "Company Description": "We provide enterprise software solutions for large corporations to manage their supply chains and inventory systems."
            }),
            ("What industry is {{Company Name}} in based on {{Company Description}}?", {
                "Company Name": "TechFlow Systems",
                "Company Description": "Leading provider of cloud-based analytics platforms for financial institutions."
            }),
            ("Summarize {{Product Description}} in one sentence", {
                "Product Description": "Our AI-powered customer service chatbot helps e-commerce businesses automatically respond to customer inquiries, process returns, and provide product recommendations 24/7."
            }),
        ]
        
        for prompt, variables in test_queries[:1]:  # Test one query
            print(f"\n{'='*60}")
            print(f"Text Generation Query: {prompt}")
            print(f"Variables: {variables}")
            print('='*60)
            
            result = await ai_text_with_graph(
                prompt=prompt,
                template_variables=variables
            )
            
            print(f"\nAnswer: {result['answer']}")
    
    # Run the test
    asyncio.run(test_text_generation())
