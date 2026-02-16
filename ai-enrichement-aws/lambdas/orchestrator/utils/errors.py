"""
Custom exception classes for Orchestrator Lambda
"""


class OrchestrationError(Exception):
    """Base exception for orchestration errors"""
    pass


class AuthenticationError(OrchestrationError):
    """Raised when authentication fails"""
    pass


class AuthorizationError(OrchestrationError):
    """Raised when user lacks permission for requested resource"""
    pass


class ValidationError(OrchestrationError):
    """Raised when request validation fails""" 
    def __init__(self, message: str, field_errors: list = None):
        super().__init__(message)
        self.field_errors = field_errors or []


class DatabaseError(OrchestrationError):
    """Raised when database operations fail"""
    pass


class QueueError(OrchestrationError):
    """Raised when SQS operations fail"""
    pass


class RateLimitError(OrchestrationError):
    """Raised when rate limits are exceeded"""
    pass
