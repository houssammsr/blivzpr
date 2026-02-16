"""
Request models for Orchestrator Lambda
Defines the structure of incoming API requests
"""

from typing import List, Dict, Any, Literal, Optional
from pydantic import BaseModel, Field, validator, model_validator


class RowData(BaseModel):
    """Single row data for enrichment"""
    rowId: str = Field(..., description="Unique row identifier")
    rowIndex: int = Field(..., description="Row index for ordered results")
    data: Dict[str, Any] = Field(..., description="Row data key-value pairs")
    
    @validator('rowId')
    def validate_row_id(cls, v):
        if not v or not v.strip():
            raise ValueError('rowId cannot be empty')
        return v.strip()
    
    @validator('data')
    def validate_data(cls, v):
        if not v:
            raise ValueError('data cannot be empty')
        return v


class EnrichmentRequest(BaseModel):
    """Main enrichment request model"""
    listId: str = Field(..., description="List ID from the database")
    rows: List[RowData] = Field(..., min_items=1, max_items=3000, description="Rows to enrich")
    prompt: str = Field(default="", max_length=5000, description="Enrichment prompt template (optional for http_api and integration tasks)")
    taskType: Literal["raven", "falcon", "falcon_v2", "aitext", "eagle", "hawk", "scrape_answer", "http_api", "integration", "enrichment"] = Field(..., description="Type of enrichment task")
    columnKey: str = Field(..., description="Column identifier for results")
    
    # Template variable support (for raven and aitext tasks)
    sourceColumns: Optional[Dict[str, str]] = Field(default=None, description="Template variable to column mapping")
    
    # AI Configuration (optional - uses user's API keys and model preferences)
    aiProvider: Optional[str] = Field(default="gemini", description="AI provider (openai, gemini, anthropic)")
    defaultModel: Optional[str] = Field(default="gemini-2.0-flash-exp", description="Default AI model")
    fastModel: Optional[str] = Field(default="gemini-2.0-flash-exp", description="Fast AI model")
    reasoningModel: Optional[str] = Field(default="gemini-2.0-flash-thinking-exp-01-21", description="Reasoning AI model")
    useBYOK: Optional[bool] = Field(default=False, description="If true, use user's encrypted API key; if false, use system API key")
    
    # HTTP API Configuration (for http_api task type)
    httpApiConfig: Optional[Dict[str, Any]] = Field(default=None, description="HTTP API request configuration")
    connectionId: Optional[str] = Field(default=None, description="HTTP API connection ID for authentication")
    
    # Integration Configuration (for integration task type)
    integrationConfig: Optional[Dict[str, Any]] = Field(default=None, description="Integration configuration with key, connectionId, and inputMappings")
    
    # Optional metadata
    batchSize: Optional[int] = Field(default=5, ge=1, le=10, description="Batch processing size")
    priority: Optional[Literal["low", "medium", "high"]] = Field(default="medium", description="Task priority")
    webhookUrl: Optional[str] = Field(default=None, description="Optional webhook for completion notification")
    
    @validator('listId')
    def validate_list_id(cls, v):
        if not v or not v.strip():
            raise ValueError('listId cannot be empty')
        return v.strip()
    
    @validator('columnKey')
    def validate_column_key(cls, v):
        if not v or not v.strip():
            raise ValueError('columnKey cannot be empty')
        return v.strip()
    
    @validator('rows')
    def validate_rows_unique(cls, v):
        """Ensure all rowIds are unique"""
        row_ids = [row.rowId for row in v]
        if len(row_ids) != len(set(row_ids)):
            raise ValueError('All rowIds must be unique')
        return v
    
    @model_validator(mode='after')
    def validate_prompt_for_task_type(self):
        """Validate prompt based on task type - runs after all fields are parsed"""
        # Allow empty prompts for http_api and integration tasks
        if self.taskType in ['http_api', 'integration']:
            return self
        
        # For AI tasks, prompt is required
        if not self.prompt or not self.prompt.strip():
            raise ValueError('prompt cannot be empty for AI enrichment tasks')
        
        # Strip and update the prompt value
        self.prompt = self.prompt.strip()
        return self
    
    class Config:
        json_schema_extra = {
            "example": {
                "listId": "list_abc123",
                "rows": [
                    {
                        "rowId": "row_1",
                        "rowIndex": 0,
                        "data": {
                            "company": "Acme Corp",
                            "website": "acme.com"
                        }
                    },
                    {
                        "rowId": "row_2",
                        "rowIndex": 1,  
                        "data": {
                            "company": "Tech Inc",
                            "website": "techinc.com"
                        }
                    }
                ],
                "prompt": "Research {{company}} at {{website}} and find their industry, size, and key products",
                "taskType": "raven",
                "columnKey": "industry_research",
                "sourceColumns": {
                    "company": "company",
                    "website": "website"
                },
                "priority": "medium"
            }
        }
