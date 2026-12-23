"""Composed KnowledgeBase repository facade."""

from __future__ import annotations

from .concepts import ConceptsMixin
from .daily_logs import DailyLogsMixin
from .database import BaseStore
from .export_seed import ExportSeedMixin
from .highlights import HighlightsMixin
from .markdown_notes import MarkdownNotesMixin
from .subjects import SubjectsMixin
from .topics import TopicsMixin


class KnowledgeBase(
    SubjectsMixin,
    TopicsMixin,
    ConceptsMixin,
    HighlightsMixin,
    MarkdownNotesMixin,
    DailyLogsMixin,
    ExportSeedMixin,
    BaseStore,
):
    """SQLite-backed personal knowledge base combining domain mixins."""
