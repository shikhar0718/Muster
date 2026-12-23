"""Highlight annotations anchored to Markdown study notes and topic notes."""

from __future__ import annotations

import sqlite3
from typing import Any

from .config import VALID_HIGHLIGHT_COLORS, VALID_HIGHLIGHT_TARGETS
from .exceptions import NotFoundError, ValidationError
from .external_time import audit_now_iso as now_iso

MAX_HIGHLIGHT_QUOTE_CHARS = 20_000
MAX_HIGHLIGHT_CONTEXT_CHARS = 120
MAX_HIGHLIGHT_NOTE_CHARS = 2_000


class HighlightsMixin:
    """CRUD operations for highlights attached to topic notes and concept study notes."""

    @staticmethod
    def _validate_target_type(target_type: str) -> str:
        cleaned = (target_type or "").strip().lower()
        if cleaned not in VALID_HIGHLIGHT_TARGETS:
            raise ValidationError(
                f"Invalid highlight target_type '{target_type}'. Expected one of {VALID_HIGHLIGHT_TARGETS}."
            )
        return cleaned

    @staticmethod
    def _validate_highlight_color(color: str | None) -> str:
        cleaned = (color if color is not None else "amber").strip().lower() or "amber"
        if cleaned not in VALID_HIGHLIGHT_COLORS:
            raise ValidationError(
                f"Invalid highlight color '{color}'. Expected one of {VALID_HIGHLIGHT_COLORS}."
            )
        return cleaned

    @staticmethod
    def _validate_highlight_offsets(start_offset: int, end_offset: int) -> tuple[int, int]:
        if isinstance(start_offset, bool) or not isinstance(start_offset, int):
            raise ValidationError("start_offset must be an integer.")
        if isinstance(end_offset, bool) or not isinstance(end_offset, int):
            raise ValidationError("end_offset must be an integer.")
        if start_offset < -1 or end_offset < -1:
            raise ValidationError("Highlight offsets cannot be less than -1.")
        if start_offset >= 0 and end_offset >= 0 and end_offset < start_offset:
            raise ValidationError("end_offset cannot be less than start_offset.")
        return start_offset, end_offset

    @staticmethod
    def _ensure_target_exists(conn: sqlite3.Connection, target_type: str, target_id: int) -> None:
        table = "topics" if target_type == "topic" else "concepts"
        label = "Topic" if target_type == "topic" else "Concept"
        row = conn.execute(f"SELECT id FROM {table} WHERE id = ?", (target_id,)).fetchone()
        if row is None:
            raise NotFoundError(f"{label} {target_id} not found.")

    def list_highlights(self, target_type: str, target_id: int) -> list[dict[str, Any]]:
        clean_type = self._validate_target_type(target_type)
        with self._connect() as conn:  # type: ignore[attr-defined]
            self._ensure_target_exists(conn, clean_type, target_id)
            rows = conn.execute(
                """
                SELECT *
                FROM note_highlights
                WHERE target_type = ? AND target_id = ?
                ORDER BY
                    CASE WHEN start_offset >= 0 THEN 0 ELSE 1 END ASC,
                    start_offset ASC,
                    created_at ASC,
                    id ASC
                """,
                (clean_type, target_id),
            ).fetchall()
            return [dict(r) for r in rows]

    def get_highlight(self, highlight_id: int) -> dict[str, Any]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute("SELECT * FROM note_highlights WHERE id = ?", (highlight_id,)).fetchone()
            if row is None:
                raise NotFoundError(f"Highlight {highlight_id} not found.")
            return dict(row)

    def create_highlight(
        self,
        target_type: str,
        target_id: int,
        quote_text: str,
        *,
        prefix_context: str = "",
        suffix_context: str = "",
        start_offset: int = -1,
        end_offset: int = -1,
        color: str = "amber",
        note: str = "",
    ) -> dict[str, Any]:
        clean_type = self._validate_target_type(target_type)
        raw_quote = quote_text or ""
        if not raw_quote.strip():
            raise ValidationError("Highlight text cannot be empty.")
        if len(raw_quote) > MAX_HIGHLIGHT_QUOTE_CHARS:
            raise ValidationError(
                f"Highlighted passage exceeds {MAX_HIGHLIGHT_QUOTE_CHARS} character limit."
            )
        clean_color = self._validate_highlight_color(color)
        clean_start, clean_end = self._validate_highlight_offsets(start_offset, end_offset)
        clean_prefix = (prefix_context or "")[-MAX_HIGHLIGHT_CONTEXT_CHARS:]
        clean_suffix = (suffix_context or "")[:MAX_HIGHLIGHT_CONTEXT_CHARS]
        clean_note = (note or "").strip()[:MAX_HIGHLIGHT_NOTE_CHARS]
        ts = now_iso()

        with self._connect() as conn:  # type: ignore[attr-defined]
            self._ensure_target_exists(conn, clean_type, target_id)
            cur = conn.execute(
                """
                INSERT INTO note_highlights (
                    target_type, target_id, quote_text, prefix_context, suffix_context,
                    start_offset, end_offset, color, note, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    clean_type,
                    target_id,
                    raw_quote,
                    clean_prefix,
                    clean_suffix,
                    clean_start,
                    clean_end,
                    clean_color,
                    clean_note,
                    ts,
                    ts,
                ),
            )
            row = conn.execute("SELECT * FROM note_highlights WHERE id = ?", (cur.lastrowid,)).fetchone()
            return dict(row)

    def update_highlight(
        self,
        highlight_id: int,
        *,
        color: str | None = None,
        note: str | None = None,
        start_offset: int | None = None,
        end_offset: int | None = None,
    ) -> dict[str, Any]:
        current = self.get_highlight(highlight_id)
        new_color = (
            self._validate_highlight_color(color)
            if color is not None
            else str(current["color"])
        )
        new_note = (
            (note or "").strip()[:MAX_HIGHLIGHT_NOTE_CHARS]
            if note is not None
            else str(current["note"])
        )
        next_start = int(current["start_offset"]) if start_offset is None else start_offset
        next_end = int(current["end_offset"]) if end_offset is None else end_offset
        clean_start, clean_end = self._validate_highlight_offsets(next_start, next_end)
        ts = now_iso()

        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute(
                """
                UPDATE note_highlights
                SET color = ?, note = ?, start_offset = ?, end_offset = ?, updated_at = ?
                WHERE id = ?
                """,
                (new_color, new_note, clean_start, clean_end, ts, highlight_id),
            )
            row = conn.execute("SELECT * FROM note_highlights WHERE id = ?", (highlight_id,)).fetchone()
            return dict(row)

    def delete_highlight(self, highlight_id: int) -> None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            cur = conn.execute("DELETE FROM note_highlights WHERE id = ?", (highlight_id,))
            if cur.rowcount == 0:
                raise NotFoundError(f"Highlight {highlight_id} not found.")
