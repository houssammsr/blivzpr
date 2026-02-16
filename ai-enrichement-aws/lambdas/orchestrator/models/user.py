"""
User model and authentication data structures
Adapted from existing better-auth database models for Lambda environment
"""

from typing import Optional, Dict, Any
from datetime import datetime
from pydantic import BaseModel, EmailStr, Field


class User(BaseModel):
    """User model matching your better-auth database schema"""
    id: str
    email: EmailStr
    name: Optional[str] = None
    image: Optional[str] = None
    email_verified: bool = False
    created_at: datetime
    updated_at: Optional[datetime] = None


class SessionData(BaseModel):
    """Session model matching your better-auth database schema"""
    id: str
    token: str
    user_id: str
    expires_at: datetime
    created_at: datetime
    updated_at: Optional[datetime] = None


class AuthenticatedUser(BaseModel):
    """Complete authenticated user data returned by auth service"""
    id: str
    email: EmailStr
    name: Optional[str] = None
    image: Optional[str] = None
    email_verified: bool = True  # Only verified users pass auth
    created_at: datetime
    session_id: str
    session_expires_at: datetime
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert to dictionary for JSON responses"""
        return {
            "id": self.id,
            "email": self.email,
            "name": self.name,
            "image": self.image,
            "email_verified": self.email_verified,
            "created_at": self.created_at.isoformat(),
            "session_id": self.session_id,
            "session_expires_at": self.session_expires_at.isoformat()
        }


class ListAccess(BaseModel):
    """List access validation model"""
    list_id: str
    user_id: str
    list_name: str
    list_owner_id: str
    has_access: bool = True
