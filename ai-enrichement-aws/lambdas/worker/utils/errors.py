"""
Custom error classes for Worker Lambda
"""


class WorkerError(Exception):
    """Base exception for worker errors"""
    pass


class EnrichmentError(WorkerError):
    """Error during enrichment execution"""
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


class APIError(WorkerError):
    """External API error (Exa, OpenAI, etc.)"""
    pass


class RateLimitError(APIError):
    def __init__(self, provider: str = 'unknown', retry_after_seconds: int | None = None, message: str | None = None):
        self.provider = provider
        self.retry_after_seconds = retry_after_seconds
        super().__init__(message or f"Rate limited by {provider}")

