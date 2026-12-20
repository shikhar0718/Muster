"""Domain exception hierarchy for Knowledge Base operations."""

from __future__ import annotations


class KnowledgeBaseError(Exception):
    """Base domain error raised by KnowledgeBase operations."""


class NotFoundError(KnowledgeBaseError):
    """Raised when a requested entity does not exist."""


class ValidationError(KnowledgeBaseError):
    """Raised when user input fails validation or uniqueness constraints."""


class FilenameConflictError(ValidationError):
    """Raised when a Markdown filename collides within a subject or on disk."""

    def __init__(
        self,
        message: str,
        *,
        conflicting_filename: str,
        suggested_filename: str,
        existing_path: str = "",
    ) -> None:
        super().__init__(message)
        self.conflicting_filename = conflicting_filename
        self.suggested_filename = suggested_filename
        self.existing_path = existing_path


class ExternalTimeError(KnowledgeBaseError):
    """Raised when external network time cannot be verified."""
