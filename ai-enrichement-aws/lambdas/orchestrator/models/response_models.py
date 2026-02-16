"""
Response models for Orchestrator Lambda
Defines the structure of API responses
"""

from typing import Optional, List, Dict, Any
from datetime import datetime
from pydantic import BaseModel, Field


class JobResponse(BaseModel):
    """Response after successful job creation"""
    jobId: str = Field(..., description="Unique job identifier")
    totalTasks: int = Field(..., description="Total number of tasks created")
    status: str = Field(default="queued", description="Job status")
    estimatedCompletionMinutes: int = Field(..., description="Estimated completion time in minutes")
    websocketUrl: str = Field(..., description="WebSocket URL for real-time updates")
    createdAt: str = Field(..., description="Job creation timestamp (ISO 8601)")
    
    class Config:
        json_encoders = {
            datetime: lambda v: v.isoformat() if v else None
        }
        json_schema_extra = {
            "example": {
                "jobId": "job_uuid_12345",
                "totalTasks": 100,
                "status": "queued",
                "estimatedCompletionMinutes": 15,
                "websocketUrl": "wss://websocket-api-id.execute-api.us-east-1.amazonaws.com/prod",
                "createdAt": "2024-11-12T02:00:00Z"
            }
        }


class ErrorResponse(BaseModel):
    """Standard error response format"""
    error: str = Field(..., description="Error message")
    errorCode: Optional[str] = Field(default=None, description="Error code for client handling")
    details: Optional[Dict[str, Any]] = Field(default=None, description="Additional error details")
    requestId: Optional[str] = Field(default=None, description="Request ID for debugging")
    
    class Config:
        json_schema_extra = {
            "example": {
                "error": "Invalid session token",
                "errorCode": "INVALID_SESSION",
                "requestId": "req_12345678"
            }
        }


class ValidationErrorResponse(BaseModel):
    """Response for validation errors with field-specific details"""
    error: str = Field(default="Validation error", description="Error message")
    errorCode: str = Field(default="VALIDATION_ERROR", description="Error code")
    validationErrors: List[Dict[str, Any]] = Field(..., description="Field-specific validation errors")
    requestId: Optional[str] = Field(default=None, description="Request ID for debugging")
    
    class Config:
        json_schema_extra = {
            "example": {
                "error": "Request validation failed",
                "errorCode": "VALIDATION_ERROR",
                "validationErrors": [
                    {
                        "field": "rows",
                        "message": "ensure this value has at least 1 items",
                        "type": "value_error.list.min_items"
                    }
                ],
                "requestId": "req_12345678"
            }
        }


class JobStatusResponse(BaseModel):
    """Response for job status queries"""
    jobId: str
    userId: str
    listId: str
    status: str
    jobType: str
    totalTasks: int
    completedTasks: int
    failedTasks: int
    createdAt: str
    updatedAt: str
    completedAt: Optional[str] = None
    estimatedCompletionMinutes: Optional[int] = None
    
    class Config:
        json_encoders = {
            datetime: lambda v: v.isoformat() if v else None
        }
        json_schema_extra = {
            "example": {
                "jobId": "job_uuid_12345",
                "userId": "user_abc123",
                "listId": "list_def456",
                "status": "completed",
                "jobType": "raven",
                "totalTasks": 100,
                "completedTasks": 95,
                "failedTasks": 5,
                "createdAt": "2024-11-12T02:00:00Z",
                "updatedAt": "2024-11-12T02:15:00Z",
                "completedAt": "2024-11-12T02:15:00Z",
                "estimatedCompletionMinutes": 15
            }
        }
