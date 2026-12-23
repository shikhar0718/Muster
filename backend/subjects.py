"""Subject repository operations."""

from __future__ import annotations

import sqlite3
from typing import Any

from .config import SUBJECT_PALETTE
from .exceptions import NotFoundError, ValidationError
from .external_time import audit_now_iso as now_iso


class SubjectsMixin:
    """CRUD operations for knowledge base subjects."""

    def list_subjects(self) -> list[dict[str, Any]]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            rows = conn.execute(
                """
                SELECT
                    s.*,
                    COUNT(DISTINCT t.id) AS topic_count,
                    COUNT(DISTINCT c.id) AS concept_count,
                    COUNT(DISTINCT CASE WHEN c.mastery = 'learning' THEN c.id END) AS learning_count,
                    COUNT(DISTINCT l.id) AS log_count,
                    (
                        SELECT COALESCE(SUM(dl.duration_minutes), 0)
                        FROM daily_logs dl
                        JOIN topics tx ON tx.id = dl.topic_id
                        WHERE tx.subject_id = s.id
                    ) AS total_minutes,
                    MAX(l.learned_date) AS last_learned_date
                FROM subjects s
                LEFT JOIN topics t ON t.subject_id = s.id
                LEFT JOIN concepts c ON c.topic_id = t.id
                LEFT JOIN daily_logs l ON l.topic_id = t.id
                GROUP BY s.id
                ORDER BY s.name COLLATE NOCASE ASC
                """
            ).fetchall()
            return [dict(r) for r in rows]

    def get_subject(self, subject_id: int) -> dict[str, Any]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute(
                """
                SELECT
                    s.*,
                    COUNT(DISTINCT t.id) AS topic_count,
                    COUNT(DISTINCT c.id) AS concept_count,
                    COUNT(DISTINCT CASE WHEN c.mastery = 'learning' THEN c.id END) AS learning_count,
                    COUNT(DISTINCT l.id) AS log_count,
                    (
                        SELECT COALESCE(SUM(dl.duration_minutes), 0)
                        FROM daily_logs dl
                        JOIN topics tx ON tx.id = dl.topic_id
                        WHERE tx.subject_id = s.id
                    ) AS total_minutes,
                    MAX(l.learned_date) AS last_learned_date
                FROM subjects s
                LEFT JOIN topics t ON t.subject_id = s.id
                LEFT JOIN concepts c ON c.topic_id = t.id
                LEFT JOIN daily_logs l ON l.topic_id = t.id
                WHERE s.id = ?
                GROUP BY s.id
                """,
                (subject_id,),
            ).fetchone()
            if row is None:
                raise NotFoundError(f"Subject {subject_id} not found.")
            subject = dict(row)
            subject["topics"] = self.list_topics(subject_id=subject_id)  # type: ignore[attr-defined]
            return subject

    def create_subject(
        self,
        name: str,
        description: str = "",
        color: str = "",
    ) -> dict[str, Any]:
        clean_name = self._require_non_empty(name, "Subject name")  # type: ignore[attr-defined]
        clean_desc = (description or "").strip()
        ts = now_iso()
        with self._connect() as conn:  # type: ignore[attr-defined]
            if not color:
                count = conn.execute("SELECT COUNT(*) FROM subjects").fetchone()[0]
                color = SUBJECT_PALETTE[count % len(SUBJECT_PALETTE)]
            try:
                cur = conn.execute(
                    """
                    INSERT INTO subjects (name, description, color, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (clean_name, clean_desc, color.strip(), ts, ts),
                )
            except sqlite3.IntegrityError as exc:
                raise ValidationError(f"Subject '{clean_name}' already exists.") from exc
            subject_id = cur.lastrowid
        return self.get_subject(int(subject_id))

    def _get_or_create_subject_in_conn(
        self,
        conn: sqlite3.Connection,
        name: str,
        *,
        description: str = "",
        color: str = "",
        ts: str | None = None,
    ) -> tuple[int, str]:
        clean_name = self._require_non_empty(name, "Subject name")  # type: ignore[attr-defined]
        existing = conn.execute(
            "SELECT id, name FROM subjects WHERE name = ? COLLATE NOCASE",
            (clean_name,),
        ).fetchone()
        if existing is not None:
            return int(existing["id"]), str(existing["name"])
        resolved_ts = ts or now_iso()
        chosen_color = color.strip()
        if not chosen_color:
            count = conn.execute("SELECT COUNT(*) FROM subjects").fetchone()[0]
            chosen_color = SUBJECT_PALETTE[count % len(SUBJECT_PALETTE)]
        try:
            cur = conn.execute(
                """
                INSERT INTO subjects (name, description, color, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (clean_name, (description or "").strip(), chosen_color, resolved_ts, resolved_ts),
            )
        except sqlite3.IntegrityError as exc:
            raise ValidationError(f"Subject '{clean_name}' already exists.") from exc
        return int(cur.lastrowid), clean_name

    def get_or_create_subject(self, name: str, description: str = "", color: str = "") -> dict[str, Any]:
        clean_name = self._require_non_empty(name, "Subject name")  # type: ignore[attr-defined]
        with self._connect() as conn:  # type: ignore[attr-defined]
            existing = conn.execute(
                "SELECT id FROM subjects WHERE name = ? COLLATE NOCASE",
                (clean_name,),
            ).fetchone()
        if existing is not None:
            return self.get_subject(int(existing["id"]))
        return self.create_subject(clean_name, description=description, color=color)

    def update_subject(
        self,
        subject_id: int,
        name: str | None = None,
        description: str | None = None,
        color: str | None = None,
    ) -> dict[str, Any]:
        current = self.get_subject(subject_id)
        new_name = (
            self._require_non_empty(name, "Subject name")  # type: ignore[attr-defined]
            if name is not None
            else current["name"]
        )
        new_desc = description.strip() if description is not None else current["description"]
        new_color = color.strip() if color is not None and color.strip() else current["color"]
        ts = now_iso()
        with self._connect() as conn:  # type: ignore[attr-defined]
            try:
                conn.execute(
                    """
                    UPDATE subjects
                    SET name = ?, description = ?, color = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (new_name, new_desc, new_color, ts, subject_id),
                )
            except sqlite3.IntegrityError as exc:
                raise ValidationError(f"Subject '{new_name}' already exists.") from exc
        return self.get_subject(subject_id)

    def delete_subject(self, subject_id: int) -> None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            exists = conn.execute("SELECT id FROM subjects WHERE id = ?", (subject_id,)).fetchone()
            if exists is None:
                raise NotFoundError(f"Subject {subject_id} not found.")
            topic_files = [
                r["note_file"]
                for r in conn.execute(
                    "SELECT note_file FROM topics WHERE subject_id = ? AND note_file != ''",
                    (subject_id,),
                ).fetchall()
            ]
            concept_files = [
                r["note_file"]
                for r in conn.execute(
                    """
                    SELECT c.note_file
                    FROM concepts c
                    JOIN topics t ON t.id = c.topic_id
                    WHERE t.subject_id = ? AND c.note_file != ''
                    """,
                    (subject_id,),
                ).fetchall()
            ]
            conn.execute(
                """
                DELETE FROM note_highlights
                WHERE (target_type = 'topic' AND target_id IN (SELECT id FROM topics WHERE subject_id = ?))
                   OR (
                       target_type = 'concept'
                       AND target_id IN (
                           SELECT c.id FROM concepts c
                           JOIN topics t ON t.id = c.topic_id
                           WHERE t.subject_id = ?
                       )
                   )
                """,
                (subject_id, subject_id),
            )
            conn.execute("DELETE FROM subjects WHERE id = ?", (subject_id,))
        self._delete_note_file_if_unreferenced([*topic_files, *concept_files])  # type: ignore[attr-defined]
