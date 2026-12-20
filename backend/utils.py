"""String normalization, SQL escaping, and filename utilities."""

from __future__ import annotations

import re


def escape_like(value: str) -> str:
    """Escape SQL LIKE wildcard characters using backslash."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def normalize_tags(tags: str | list[str] | None) -> str:
    """Normalize comma-separated or list tags into a clean deduplicated string."""
    if tags is None:
        return ""
    raw_items = tags.split(",") if isinstance(tags, str) else [str(item) for item in tags]
    seen: set[str] = set()
    cleaned: list[str] = []
    for item in raw_items:
        tag = re.sub(r"\s+", " ", item.strip())
        if not tag:
            continue
        key = tag.lower()
        if key not in seen:
            seen.add(key)
            cleaned.append(tag)
    return ", ".join(cleaned)


def slugify_filename(name: str) -> str:
    """Create a filesystem-safe filename segment."""
    slug = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "-", name.strip())
    slug = re.sub(r"\s+", " ", slug).strip(". ")
    return slug or "untitled"


def build_fts_query(raw_query: str) -> str | None:
    """Convert raw user search text into a safe SQLite FTS5 prefix-AND query."""
    cleaned = (raw_query or "").strip()
    if not cleaned or any(ch in cleaned for ch in ("%", "_", "\\")):
        return None
    tokens = re.findall(r"\w+", cleaned, flags=re.UNICODE)
    if not tokens:
        return None
    return " ".join(f'"{tok}"*' for tok in tokens)


def clean_snippet(text: str | None) -> str:
    """Collapse internal whitespace/newlines in an FTS5 snippet."""
    if not text:
        return ""
    return re.sub(r"\s+", " ", text).strip()
