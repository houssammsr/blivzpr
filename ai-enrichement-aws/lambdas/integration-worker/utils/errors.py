"""
Custom error classes for Integration Worker Lambda
"""


class WorkerError(Exception):
    """Base exception for worker errors"""
    pass


class IntegrationError(WorkerError):
    """Error during integration API execution"""
    pass


class DatabaseError(WorkerError):
    """Database operation error"""
    pass


class QueueError(WorkerError):
    """SQS queue error"""
    pass


class ValidationError(WorkerError):
    """Data validation error"""
    pass


class RateLimitError(WorkerError):
    """Rate limit exceeded"""
    def __init__(self, provider: str = 'unknown', retry_after_seconds: int | None = None, message: str | None = None):
        self.provider = provider
        self.retry_after_seconds = retry_after_seconds
        super().__init__(message or f"Rate limited by {provider}")
