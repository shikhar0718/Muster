"""Daily learning logs, calendar queries, and dashboard summary."""

from __future__ import annotations

import datetime as dt
import re
import sqlite3
from pathlib import Path
from typing import Any

from .config import VALID_MASTERY
from .exceptions import ExternalTimeError, NotFoundError, ValidationError
from .external_time import now_iso, today_str, validate_date, validate_not_future_date


class DailyLogsMixin:
    """CRUD and aggregation queries for daily learning entries."""

    @staticmethod
    def _parse_duration(value: Any) -> int | None:
        if value is None or value == "":
            return None
        if isinstance(value, bool):
            raise ValidationError("Duration must be an integer number of minutes.")
        try:
            minutes = int(value)
        except (TypeError, ValueError) as exc:
            raise ValidationError("Duration must be an integer number of minutes.") from exc
        if minutes < 0:
            raise ValidationError("Duration cannot be negative.")
        return minutes

    def create_daily_log(
        self,
        *,
        learned_date: str | None = None,
        topic_id: int | None = None,
        subject_id: int | None = None,
        subject_name: str | None = None,
        topic_name: str | None = None,
        title: str,
        notes: str = "",
        concepts_summary: str = "",
        duration_minutes: int | None = None,
        new_concepts: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        """Register what was learned on a day, resolving/creating subject & topic as needed."""
        external_today = today_str()
        clean_date = validate_not_future_date(learned_date or external_today, current_today=external_today)
        clean_title = self._require_non_empty(title, "Learning entry title")  # type: ignore[attr-defined]
        parsed_duration = self._parse_duration(duration_minutes)

        self._prevalidate_log_concepts(
            topic_id=topic_id,
            subject_id=subject_id,
            subject_name=subject_name,
            topic_name=topic_name,
            new_concepts=new_concepts,
        )

        ts = now_iso()
        written_files: list[str] = []
        try:
            with self._connect() as conn:  # type: ignore[attr-defined]
                resolved_topic_id, resolved_subject_id, resolved_subject_name, resolved_topic_name = (
                    self._resolve_topic_for_log_in_conn(
                        conn,
                        topic_id=topic_id,
                        subject_id=subject_id,
                        subject_name=subject_name,
                        topic_name=topic_name,
                        ts=ts,
                    )
                )
                cur = conn.execute(
                    """
                    INSERT INTO daily_logs (
                        learned_date, topic_id, title, notes, concepts_summary, duration_minutes, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        clean_date,
                        resolved_topic_id,
                        clean_title,
                        notes or "",
                        (concepts_summary or "").strip(),
                        parsed_duration,
                        ts,
                        ts,
                    ),
                )
                log_id = int(cur.lastrowid)
                self._touch_topic(conn, resolved_topic_id, ts)  # type: ignore[attr-defined]

                if new_concepts:
                    for item in new_concepts:
                        c_title = (item.get("title") or "").strip()
                        if not c_title:
                            continue
                        self._insert_concept_in_conn(  # type: ignore[attr-defined]
                            conn,
                            topic_id=resolved_topic_id,
                            subject_id=resolved_subject_id,
                            subject_name=resolved_subject_name,
                            topic_name=resolved_topic_name,
                            title=c_title,
                            explanation=item.get("explanation", ""),
                            example=item.get("example", ""),
                            mastery=item.get("mastery", "learning") or "learning",
                            daily_log_id=log_id,
                            study_markdown=item.get("study_markdown", "") or "",
                            create_note_file=bool(item.get("create_note_file")),
                            note_filename=item.get("note_filename"),
                            learned_date=clean_date,
                            ts=ts,
                            written_files=written_files,
                        )
        except Exception:
            if written_files:
                self._unlink_paths_and_prune(written_files)  # type: ignore[attr-defined]
            raise

        return self.get_daily_log(log_id)

    def _prevalidate_log_concepts(
        self,
        *,
        topic_id: int | None,
        subject_id: int | None,
        subject_name: str | None,
        topic_name: str | None,
        new_concepts: list[dict[str, Any]] | None,
    ) -> None:
        if not new_concepts:
            return
        non_empty = [item for item in new_concepts if (item.get("title") or "").strip()]
        if not non_empty:
            return

        for item in non_empty:
            mastery = item.get("mastery") or "learning"
            if mastery not in VALID_MASTERY:
                raise ValidationError(f"Invalid mastery '{mastery}'. Expected one of {VALID_MASTERY}.")

        with_filenames = [item for item in non_empty if (item.get("note_filename") or "").strip()]
        if not with_filenames:
            return

        resolved_subject_id: int | None = None
        if topic_id is not None:
            topic = self.get_topic(topic_id)  # type: ignore[attr-defined]
            resolved_subject_id = int(topic["subject_id"])
            resolved_subject_name = str(topic["subject_name"])
            resolved_topic_name = str(topic["name"])
        else:
            clean_topic_name = (topic_name or "").strip()
            if not clean_topic_name:
                raise ValidationError("Select an existing topic or enter a new topic name.")
            resolved_topic_name = clean_topic_name
            if subject_id is not None:
                subj = self.get_subject(subject_id)  # type: ignore[attr-defined]
                resolved_subject_id = int(subj["id"])
                resolved_subject_name = str(subj["name"])
            elif subject_name and subject_name.strip():
                clean_subj_name = subject_name.strip()
                with self._connect() as conn:  # type: ignore[attr-defined]
                    row = conn.execute(
                        "SELECT id, name FROM subjects WHERE name = ? COLLATE NOCASE",
                        (clean_subj_name,),
                    ).fetchone()
                if row is not None:
                    resolved_subject_id = int(row["id"])
                    resolved_subject_name = str(row["name"])
                else:
                    resolved_subject_name = clean_subj_name
            else:
                raise ValidationError("Select a subject or enter a new subject name.")

        seen_basenames: set[str] = set()
        seen_paths: set[str] = set()
        for item in with_filenames:
            raw_fname = str(item["note_filename"])
            resolved_rel = self._resolve_explicit_note_relpath(  # type: ignore[attr-defined]
                raw_fname,
                default_dir_parts=(resolved_subject_name, resolved_topic_name),
                subject_id=resolved_subject_id,
                extra_basenames=seen_basenames,
                extra_paths=seen_paths,
            )
            seen_basenames.add(Path(resolved_rel).name.lower())
            seen_paths.add(resolved_rel.lower())

    def _resolve_topic_for_log_in_conn(
        self,
        conn: sqlite3.Connection,
        *,
        topic_id: int | None,
        subject_id: int | None,
        subject_name: str | None,
        topic_name: str | None,
        ts: str,
    ) -> tuple[int, int, str, str]:
        if topic_id is not None:
            row = conn.execute(
                """
                SELECT t.id, t.name AS topic_name, t.subject_id, s.name AS subject_name
                FROM topics t
                JOIN subjects s ON s.id = t.subject_id
                WHERE t.id = ?
                """,
                (topic_id,),
            ).fetchone()
            if row is None:
                raise NotFoundError(f"Topic {topic_id} not found.")
            return int(row["id"]), int(row["subject_id"]), str(row["subject_name"]), str(row["topic_name"])

        clean_topic_name = (topic_name or "").strip()
        if not clean_topic_name:
            raise ValidationError("Select an existing topic or enter a new topic name.")

        if subject_id is not None:
            s_row = conn.execute("SELECT id, name FROM subjects WHERE id = ?", (subject_id,)).fetchone()
            if s_row is None:
                raise NotFoundError(f"Subject {subject_id} not found.")
            resolved_subject_id, resolved_subject_name = int(s_row["id"]), str(s_row["name"])
        elif subject_name and subject_name.strip():
            resolved_subject_id, resolved_subject_name = self._get_or_create_subject_in_conn(  # type: ignore[attr-defined]
                conn, subject_name.strip(), ts=ts
            )
        else:
            raise ValidationError("Select a subject or enter a new subject name.")

        resolved_topic_id, resolved_topic_name = self._get_or_create_topic_in_conn(  # type: ignore[attr-defined]
            conn, resolved_subject_id, clean_topic_name, ts=ts
        )
        return resolved_topic_id, resolved_subject_id, resolved_subject_name, resolved_topic_name

    def get_daily_log(self, log_id: int) -> dict[str, Any]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute(
                """
                SELECT
                    l.*,
                    t.name AS topic_name,
                    t.subject_id,
                    s.name AS subject_name,
                    s.color AS subject_color
                FROM daily_logs l
                JOIN topics t ON t.id = l.topic_id
                JOIN subjects s ON s.id = t.subject_id
                WHERE l.id = ?
                """,
                (log_id,),
            ).fetchone()
            if row is None:
                raise NotFoundError(f"Daily log {log_id} not found.")
            log = dict(row)
            log["linked_concepts"] = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM concepts WHERE daily_log_id = ? ORDER BY id ASC",
                    (log_id,),
                ).fetchall()
            ]
            return log

    def update_daily_log(
        self,
        log_id: int,
        learned_date: str | None = None,
        topic_id: int | None = None,
        title: str | None = None,
        notes: str | None = None,
        concepts_summary: str | None = None,
        duration_minutes: int | None = None,
        clear_duration: bool = False,
    ) -> dict[str, Any]:
        current = self.get_daily_log(log_id)
        new_date = validate_not_future_date(learned_date) if learned_date is not None else current["learned_date"]
        new_topic_id = topic_id if topic_id is not None else current["topic_id"]
        if new_topic_id != current["topic_id"]:
            self.get_topic(new_topic_id)  # type: ignore[attr-defined]
        new_title = (
            self._require_non_empty(title, "Learning entry title")  # type: ignore[attr-defined]
            if title is not None
            else current["title"]
        )
        new_notes = notes if notes is not None else current["notes"]
        new_concepts_summary = (
            concepts_summary.strip() if concepts_summary is not None else current["concepts_summary"]
        )
        if clear_duration:
            new_duration = None
        elif duration_minutes is not None:
            new_duration = self._parse_duration(duration_minutes)
        else:
            new_duration = current["duration_minutes"]

        ts = now_iso()
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute(
                """
                UPDATE daily_logs
                SET learned_date = ?, topic_id = ?, title = ?, notes = ?,
                    concepts_summary = ?, duration_minutes = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    new_date,
                    new_topic_id,
                    new_title,
                    new_notes,
                    new_concepts_summary,
                    new_duration,
                    ts,
                    log_id,
                ),
            )
            self._touch_topic(conn, new_topic_id, ts)  # type: ignore[attr-defined]
        return self.get_daily_log(log_id)

    def _prevalidate_log_concepts(
        self,
        *,
        topic_id: int | None,
        subject_id: int | None,
        subject_name: str | None,
        topic_name: str | None,
        new_concepts: list[dict[str, Any]] | None,
    ) -> None:
        if not new_concepts:
            return
        with_filenames = [
            item
            for item in new_concepts
            if (item.get("title") or "").strip() and (item.get("note_filename") or "").strip()
        ]
        if not with_filenames:
            return

        resolved_subject_id: int | None = None
        if topic_id is not None:
            topic = self.get_topic(topic_id)  # type: ignore[attr-defined]
            resolved_subject_id = int(topic["subject_id"])
            resolved_subject_name = str(topic["subject_name"])
            resolved_topic_name = str(topic["name"])
        else:
            clean_topic_name = (topic_name or "").strip()
            if not clean_topic_name:
                raise ValidationError("Select an existing topic or enter a new topic name.")
            resolved_topic_name = clean_topic_name
            if subject_id is not None:
                subj = self.get_subject(subject_id)  # type: ignore[attr-defined]
                resolved_subject_id = int(subj["id"])
                resolved_subject_name = str(subj["name"])
            elif subject_name and subject_name.strip():
                clean_subj_name = subject_name.strip()
                with self._connect() as conn:  # type: ignore[attr-defined]
                    row = conn.execute(
                        "SELECT id, name FROM subjects WHERE name = ? COLLATE NOCASE",
                        (clean_subj_name,),
                    ).fetchone()
                if row is not None:
                    resolved_subject_id = int(row["id"])
                    resolved_subject_name = str(row["name"])
                else:
                    resolved_subject_name = clean_subj_name
            else:
                raise ValidationError("Select a subject or enter a new subject name.")

        seen_basenames: set[str] = set()
        seen_paths: set[str] = set()
        for item in with_filenames:
            raw_fname = str(item["note_filename"])
            resolved_rel = self._resolve_explicit_note_relpath(  # type: ignore[attr-defined]
                raw_fname,
                default_dir_parts=(resolved_subject_name, resolved_topic_name),
                subject_id=resolved_subject_id,
                extra_basenames=seen_basenames,
                extra_paths=seen_paths,
            )
            seen_basenames.add(Path(resolved_rel).name.lower())
            seen_paths.add(resolved_rel.lower())

    def delete_daily_log(self, log_id: int) -> None:
        current = self.get_daily_log(log_id)
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute("DELETE FROM daily_logs WHERE id = ?", (log_id,))
            self._touch_topic(conn, current["topic_id"])  # type: ignore[attr-defined]

    def get_day_overview(self, target_date: str | None = None) -> dict[str, Any]:
        """Return everything learned on a particular day (logs + concepts created that day)."""
        clean_date = validate_date(target_date or today_str())
        with self._connect() as conn:  # type: ignore[attr-defined]
            logs = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT
                        l.*,
                        t.name AS topic_name,
                        t.subject_id,
                        s.name AS subject_name,
                        s.color AS subject_color
                    FROM daily_logs l
                    JOIN topics t ON t.id = l.topic_id
                    JOIN subjects s ON s.id = t.subject_id
                    WHERE l.learned_date = ?
                    ORDER BY l.created_at ASC, l.id ASC
                    """,
                    (clean_date,),
                ).fetchall()
            ]
            log_ids = [log["id"] for log in logs]
            concepts_by_log: dict[int, list[dict[str, Any]]] = {lid: [] for lid in log_ids}
            if log_ids:
                placeholders = ",".join("?" for _ in log_ids)
                for c in conn.execute(
                    f"SELECT * FROM concepts WHERE daily_log_id IN ({placeholders}) ORDER BY id ASC",
                    log_ids,
                ).fetchall():
                    c_dict = dict(c)
                    concepts_by_log.setdefault(c_dict["daily_log_id"], []).append(c_dict)

            for log in logs:
                log["linked_concepts"] = concepts_by_log.get(log["id"], [])

            standalone_concepts = [
                dict(r)
                for r in conn.execute(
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
                    WHERE c.daily_log_id IS NULL
                      AND c.learned_date = ?
                    ORDER BY c.created_at ASC, c.id ASC
                    """,
                    (clean_date,),
                ).fetchall()
            ]

        subjects_touched = sorted(
            {log["subject_name"] for log in logs} | {c["subject_name"] for c in standalone_concepts}
        )
        topics_touched = sorted(
            {log["topic_name"] for log in logs} | {c["topic_name"] for c in standalone_concepts}
        )
        total_minutes = sum(log["duration_minutes"] or 0 for log in logs)
        total_concepts = sum(len(log["linked_concepts"]) for log in logs) + len(standalone_concepts)

        return {
            "date": clean_date,
            "logs": logs,
            "standalone_concepts": standalone_concepts,
            "summary": {
                "entry_count": len(logs),
                "standalone_concept_count": len(standalone_concepts),
                "concept_count": total_concepts,
                "subject_count": len(subjects_touched),
                "topic_count": len(topics_touched),
                "subjects": subjects_touched,
                "topics": topics_touched,
                "total_minutes": total_minutes,
            },
        }

    def list_learning_days(self, month: str | None = None, limit: int = 90) -> list[dict[str, Any]]:
        """List dates with learning activity (daily logs + standalone concepts), optionally filtered by YYYY-MM."""
        params: list[Any] = []
        where = ""
        if month:
            if not re.fullmatch(r"\d{4}-\d{2}", month.strip()):
                raise ValidationError("Month filter must be YYYY-MM.")
            where = "WHERE SUBSTR(activity_date, 1, 7) = ?"
            params.append(month.strip())
        params.append(limit)
        with self._connect() as conn:  # type: ignore[attr-defined]
            rows = conn.execute(
                f"""
                WITH daily_activity AS (
                    SELECT
                        l.learned_date AS activity_date,
                        l.topic_id AS topic_id,
                        t.subject_id AS subject_id,
                        t.name AS topic_name,
                        1 AS log_inc,
                        0 AS concept_inc,
                        COALESCE(l.duration_minutes, 0) AS minutes
                    FROM daily_logs l
                    JOIN topics t ON t.id = l.topic_id

                    UNION ALL

                    SELECT
                        c.learned_date AS activity_date,
                        c.topic_id AS topic_id,
                        t.subject_id AS subject_id,
                        t.name AS topic_name,
                        0 AS log_inc,
                        1 AS concept_inc,
                        0 AS minutes
                    FROM concepts c
                    JOIN topics t ON t.id = c.topic_id
                    WHERE c.daily_log_id IS NULL AND c.learned_date != ''
                )
                SELECT
                    activity_date AS date,
                    SUM(log_inc + concept_inc) AS entry_count,
                    SUM(log_inc) AS log_count,
                    SUM(concept_inc) AS standalone_concept_count,
                    COUNT(DISTINCT topic_id) AS topic_count,
                    COUNT(DISTINCT subject_id) AS subject_count,
                    SUM(minutes) AS total_minutes,
                    GROUP_CONCAT(DISTINCT topic_name) AS topic_names
                FROM daily_activity
                {where}
                GROUP BY activity_date
                ORDER BY activity_date DESC
                LIMIT ?
                """,
                params,
            ).fetchall()
            return [dict(r) for r in rows]

    def get_dashboard(self) -> dict[str, Any]:
        time_verified = True
        time_error = ""
        try:
            today = today_str()
        except ExternalTimeError as exc:
            today = ""
            time_verified = False
            time_error = str(exc)

        with self._connect() as conn:  # type: ignore[attr-defined]
            stats = {
                "subjects": conn.execute("SELECT COUNT(*) FROM subjects").fetchone()[0],
                "topics": conn.execute("SELECT COUNT(*) FROM topics").fetchone()[0],
                "concepts": conn.execute("SELECT COUNT(*) FROM concepts").fetchone()[0],
                "mastered_concepts": conn.execute(
                    "SELECT COUNT(*) FROM concepts WHERE mastery = 'mastered'"
                ).fetchone()[0],
                "needs_review_concepts": conn.execute(
                    "SELECT COUNT(*) FROM concepts WHERE mastery = 'learning'"
                ).fetchone()[0],
                "resources": conn.execute("SELECT COUNT(*) FROM resources").fetchone()[0],
                "logs": conn.execute("SELECT COUNT(*) FROM daily_logs").fetchone()[0],
                "total_minutes": int(
                    conn.execute(
                        "SELECT COALESCE(SUM(duration_minutes), 0) FROM daily_logs"
                    ).fetchone()[0]
                ),
            }
            active_dates = {
                str(r["activity_date"])
                for r in conn.execute(
                    """
                    SELECT learned_date AS activity_date FROM daily_logs
                    UNION
                    SELECT learned_date AS activity_date
                    FROM concepts
                    WHERE daily_log_id IS NULL AND learned_date != ''
                    """
                ).fetchall()
                if r["activity_date"]
            }
            stats["learning_days"] = len(active_dates)

            anchor_iso = today or (max(active_dates) if active_dates else "")
            streak_days = 0
            if anchor_iso:
                anchor_dt = dt.date.fromisoformat(anchor_iso)
                cursor = anchor_dt
                if today and anchor_iso not in active_dates:
                    cursor = anchor_dt - dt.timedelta(days=1)
                while cursor.isoformat() in active_dates:
                    streak_days += 1
                    cursor -= dt.timedelta(days=1)

            weekly_minutes = 0
            if anchor_iso:
                week_start = (dt.date.fromisoformat(anchor_iso) - dt.timedelta(days=6)).isoformat()
                weekly_minutes = int(
                    conn.execute(
                        """
                        SELECT COALESCE(SUM(duration_minutes), 0)
                        FROM daily_logs
                        WHERE learned_date BETWEEN ? AND ?
                        """,
                        (week_start, anchor_iso),
                    ).fetchone()[0]
                )

            stats["streak_days"] = streak_days
            stats["weekly_minutes"] = weekly_minutes

            review_concepts = [
                dict(r)
                for r in conn.execute(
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
                    WHERE c.mastery = 'learning'
                    ORDER BY c.updated_at ASC, c.id ASC
                    LIMIT 8
                    """
                ).fetchall()
            ]
            recent_logs = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT
                        l.*,
                        t.name AS topic_name,
                        t.subject_id,
                        s.name AS subject_name,
                        s.color AS subject_color
                    FROM daily_logs l
                    JOIN topics t ON t.id = l.topic_id
                    JOIN subjects s ON s.id = t.subject_id
                    ORDER BY l.learned_date DESC, l.id DESC
                    LIMIT 10
                    """
                ).fetchall()
            ]
        today_overview = (
            self.get_day_overview(today)
            if today
            else {
                "date": "",
                "logs": [],
                "standalone_concepts": [],
                "summary": {
                    "entry_count": 0,
                    "standalone_concept_count": 0,
                    "concept_count": 0,
                    "subject_count": 0,
                    "topic_count": 0,
                    "subjects": [],
                    "topics": [],
                    "total_minutes": 0,
                },
            }
        )
        return {
            "today": today,
            "time_verified": time_verified,
            "time_error": time_error,
            "stats": stats,
            "today_overview": today_overview,
            "recent_logs": recent_logs,
            "recent_days": self.list_learning_days(limit=14),
            "review_concepts": review_concepts,
            "subjects": self.list_subjects(),  # type: ignore[attr-defined]
            "recent_topics": self.list_topics()[:8],  # type: ignore[attr-defined]
        }
