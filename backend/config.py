"""Application paths and domain constants."""

from __future__ import annotations

from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = ROOT_DIR / "data" / "knowledge_base.db"
DEFAULT_NOTES_DIR = ROOT_DIR / "notes"
EXPORT_DIR = ROOT_DIR / "exports"
FRONTEND_DIST_DIR = ROOT_DIR / "frontend" / "dist"
MAX_BODY_BYTES = 2 * 1024 * 1024

VALID_MASTERY = ("learning", "familiar", "mastered")
VALID_RESOURCE_KINDS = ("article", "video", "book", "docs", "code", "note")
SUBJECT_PALETTE = (
    "#2f6b5d",
    "#5a8f82",
    "#c89b54",
    "#9c7a54",
    "#4b7888",
    "#6e8b63",
    "#b87a56",
    "#657772",
)
