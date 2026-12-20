"""Concept repository operations."""

from __future__ import annotations

from typing import Any

from .config import VALID_MASTERY
from .exceptions import ExternalTimeError, NotFoundError, ValidationError
from .external_time import audit_now_iso, now_iso, validate_not_future_date


class ConceptsMixin:
    """CRUD operations for concepts attached to topics."""

    @staticmethod
    def _default_concept_template(title: str, explanation: str = "") -> str:
        lines = [f"# {title}", "", "## Overview", ""]
        if explanation and explanation.strip():
            lines.extend([explanation.strip(), ""])
        else:
            lines.extend(["Add your detailed notes here.", ""])
        lines.extend(["## How It Works", "", "", "## Trade-offs & Use Cases", "", "", "## References", ""])
        return "\n".join(lines)

    def get_concept(self, concept_id: int) -> dict[str, Any]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute(
                """
                SELECT
                    c.*,
                    t.name AS topic_name,
                    t.subject_id,
                    s.name AS subject_name,
                    s.color AS subject_color
                FROM concepts c
                JOIN topics t ON t.id = c.topic_id
                JOIN subjects s ON s.id = t.subject_id
                WHERE c.id = ?
                """,
                (concept_id,),
            ).fetchone()
            if row is None:
                raise NotFoundError(f"Concept {concept_id} not found.")
            concept = dict(row)
            if concept.get("note_file"):
                loaded = self._read_note_with_stat(concept["note_file"])  # type: ignore[attr-defined]
                if loaded is not None:
                    disk_c, mtime_ns, size = loaded
                    if disk_c != concept["study_markdown"]:
                        concept["study_markdown"] = disk_c
                        conn.execute(
                            "UPDATE concepts SET study_markdown = ?, note_mtime_ns = ?, note_size = ? WHERE id = ?",
                            (disk_c, mtime_ns, size, concept_id),
                        )
                    elif mtime_ns != concept.get("note_mtime_ns") or size != concept.get("note_size"):
                        conn.execute(
                            "UPDATE concepts SET note_mtime_ns = ?, note_size = ? WHERE id = ?",
                            (mtime_ns, size, concept_id),
                        )
                concept["abs_note_path"] = str(self.resolve_note_path(concept["note_file"]))  # type: ignore[attr-defined]
            else:
                concept["abs_note_path"] = ""
            concept["has_markdown"] = bool(
                concept.get("note_file") or (concept.get("study_markdown") or "").strip()
            )
            return concept

    def find_concept_by_title(self, title: str, topic_id: int | None = None) -> dict[str, Any] | None:
        clean_title = (title or "").strip()
        if not clean_title:
            return None
        with self._connect() as conn:  # type: ignore[attr-defined]
            if topic_id is not None:
                row = conn.execute(
                    "SELECT id FROM concepts WHERE topic_id = ? AND title = ? COLLATE NOCASE ORDER BY id ASC LIMIT 1",
                    (topic_id, clean_title),
                ).fetchone()
            else:
                row = conn.execute(
                    "SELECT id FROM concepts WHERE title = ? COLLATE NOCASE ORDER BY id ASC LIMIT 1",
                    (clean_title,),
                ).fetchone()
        return self.get_concept(int(row["id"])) if row is not None else None

    def add_concept(
        self,
        topic_id: int,
        title: str,
        explanation: str = "",
        example: str = "",
        mastery: str = "learning",
        daily_log_id: int | None = None,
        study_markdown: str = "",
        create_note_file: bool = False,
        note_filename: str | None = None,
        learned_date: str | None = None,
    ) -> dict[str, Any]:
        clean_title = self._require_non_empty(title, "Concept title")  # type: ignore[attr-defined]
        if mastery not in VALID_MASTERY:
            raise ValidationError(f"Invalid mastery '{mastery}'. Expected one of {VALID_MASTERY}.")
        topic = self.get_topic(topic_id)  # type: ignore[attr-defined]
        if learned_date:
            ts = now_iso()
            clean_learned_date = validate_not_future_date(learned_date, current_today=ts[:10])
        else:
            try:
                ts = now_iso()
                clean_learned_date = ts[:10]
            except ExternalTimeError:
                ts = audit_now_iso()
                clean_learned_date = ""
        if note_filename and note_filename.strip():
            self._resolve_explicit_note_relpath(  # type: ignore[attr-defined]
                note_filename,
                default_dir_parts=(topic["subject_name"], topic["name"]),
                subject_id=topic["subject_id"],
            )
        with self._connect() as conn:  # type: ignore[attr-defined]
            cur = conn.execute(
                """
                INSERT INTO concepts (
                    topic_id, daily_log_id, title, explanation, example, study_markdown,
                    mastery, learned_date, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    topic_id,
                    daily_log_id,
                    clean_title,
                    (explanation or "").strip(),
                    example or "",
                    study_markdown or "",
                    mastery,
                    clean_learned_date,
                    ts,
                    ts,
                ),
            )
            self._touch_topic(conn, topic_id, ts)  # type: ignore[attr-defined]
            concept_id = int(cur.lastrowid)

        if create_note_file or note_filename or (study_markdown and study_markdown.strip()):
            initial = (
                study_markdown
                if (study_markdown and study_markdown.strip())
                else self._default_concept_template(clean_title, explanation)
            )
            self.save_concept_markdown(concept_id, initial, filename=note_filename)  # type: ignore[attr-defined]

        return self.get_concept(concept_id)

    def update_concept(
        self,
        concept_id: int,
        title: str | None = None,
        explanation: str | None = None,
        example: str | None = None,
        mastery: str | None = None,
    ) -> dict[str, Any]:
        current = self.get_concept(concept_id)
        new_title = (
            self._require_non_empty(title, "Concept title")  # type: ignore[attr-defined]
            if title is not None
            else current["title"]
        )
        new_expl = explanation.strip() if explanation is not None else current["explanation"]
        new_example = example if example is not None else current["example"]
        new_mastery = mastery if mastery is not None else current["mastery"]
        if new_mastery not in VALID_MASTERY:
            raise ValidationError(f"Invalid mastery '{new_mastery}'. Expected one of {VALID_MASTERY}.")
        ts = audit_now_iso()
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute(
                """
                UPDATE concepts
                SET title = ?, explanation = ?, example = ?, mastery = ?, updated_at = ?
                WHERE id = ?
                """,
                (new_title, new_expl, new_example, new_mastery, ts, concept_id),
            )
            self._touch_topic(conn, current["topic_id"], ts)  # type: ignore[attr-defined]
        return self.get_concept(concept_id)

    def delete_concept(self, concept_id: int) -> None:
        current = self.get_concept(concept_id)
        old_note_file = current.get("note_file") or ""
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute("DELETE FROM concepts WHERE id = ?", (concept_id,))
            self._touch_topic(conn, current["topic_id"])  # type: ignore[attr-defined]
        if old_note_file:
            self._delete_note_file_if_unreferenced(old_note_file)  # type: ignore[attr-defined]
