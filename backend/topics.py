"""Topic repository, full-text search, resources, and topic relations."""

from __future__ import annotations

import sqlite3
from typing import Any

from .config import VALID_MASTERY, VALID_RESOURCE_KINDS
from .exceptions import NotFoundError, ValidationError
from .external_time import audit_now_iso as now_iso
from .utils import build_fts_query, clean_snippet, escape_like, normalize_tags


class TopicsMixin:
    """Operations for topics, topic search, attached resources, and cross-links."""

    def list_topics(
        self,
        subject_id: int | None = None,
        tag: str | None = None,
        needs_review: bool = False,
    ) -> list[dict[str, Any]]:
        query = """
            SELECT
                t.*,
                s.name AS subject_name,
                s.color AS subject_color,
                COUNT(DISTINCT c.id) AS concept_count,
                COUNT(DISTINCT CASE WHEN c.mastery = 'mastered' THEN c.id END) AS mastered_count,
                COUNT(DISTINCT CASE WHEN c.mastery = 'learning' THEN c.id END) AS learning_count,
                COUNT(DISTINCT r.id) AS resource_count,
                COUNT(DISTINCT l.id) AS log_count,
                MAX(l.learned_date) AS last_learned_date
            FROM topics t
            JOIN subjects s ON s.id = t.subject_id
            LEFT JOIN concepts c ON c.topic_id = t.id
            LEFT JOIN resources r ON r.topic_id = t.id
            LEFT JOIN daily_logs l ON l.topic_id = t.id
        """
        clauses: list[str] = []
        params: list[Any] = []
        if subject_id is not None:
            clauses.append("t.subject_id = ?")
            params.append(subject_id)
        if tag:
            escaped = escape_like(tag.strip())
            clauses.append("t.tags LIKE ? ESCAPE '\\'")
            params.append(f"%{escaped}%")
        if needs_review:
            clauses.append(
                "EXISTS (SELECT 1 FROM concepts cx WHERE cx.topic_id = t.id AND cx.mastery = 'learning')"
            )
        if clauses:
            query += " WHERE " + " AND ".join(clauses)
        query += " GROUP BY t.id ORDER BY t.updated_at DESC, t.name COLLATE NOCASE ASC"

        with self._connect() as conn:  # type: ignore[attr-defined]
            rows = conn.execute(query, params).fetchall()
            topics = [dict(r) for r in rows]
        if tag:
            target = tag.strip().lower()
            topics = [
                t
                for t in topics
                if any(part.strip().lower() == target for part in t["tags"].split(",") if part.strip())
            ]
        return topics

    @staticmethod
    def _fts_lookup(
        conn: sqlite3.Connection,
        sql: str,
        fts_query: str | None,
    ) -> dict[int, tuple[float, str]]:
        if not fts_query:
            return {}
        out: dict[int, tuple[float, str]] = {}
        for row in conn.execute(sql, (fts_query,)).fetchall():
            out[int(row["doc_id"])] = (float(row["fts_rank"]), clean_snippet(row["match_snippet"]))
        return out

    def search_topics(
        self,
        query: str,
        subject_id: int | None = None,
        include_content: bool = False,
        needs_review: bool = False,
        *,
        _sync_disk: bool = True,
    ) -> list[dict[str, Any]]:
        """Search topics by name (ranked: exact > prefix > substring) and FTS5 content."""
        cleaned = (query or "").strip()
        if not cleaned:
            return self.list_topics(subject_id=subject_id, needs_review=needs_review)

        if include_content and _sync_disk:
            self.sync_notes_from_disk()  # type: ignore[attr-defined]

        escaped = escape_like(cleaned)
        like_any = f"%{escaped}%"
        like_prefix = f"{escaped}%"
        fts_query = build_fts_query(cleaned) if include_content else None

        with self._connect() as conn:  # type: ignore[attr-defined]
            topic_fts = self._fts_lookup(
                conn,
                """
                SELECT
                    rowid AS doc_id,
                    bm25(topics_fts, 5.0, 2.0, 2.0, 1.0) AS fts_rank,
                    snippet(topics_fts, -1, '', '', ' ... ', 16) AS match_snippet
                FROM topics_fts
                WHERE topics_fts MATCH ?
                """,
                fts_query,
            )
            concept_fts_by_topic: dict[int, tuple[float, str]] = {}
            if fts_query:
                for row in conn.execute(
                    """
                    SELECT
                        cx.topic_id AS topic_id,
                        bm25(concepts_fts, 4.0, 2.0, 1.0, 1.0) AS fts_rank,
                        snippet(concepts_fts, -1, '', '', ' ... ', 16) AS match_snippet
                    FROM concepts_fts
                    JOIN concepts cx ON cx.id = concepts_fts.rowid
                    WHERE concepts_fts MATCH ?
                    ORDER BY fts_rank ASC
                    """,
                    (fts_query,),
                ).fetchall():
                    tid = int(row["topic_id"])
                    if tid not in concept_fts_by_topic:
                        concept_fts_by_topic[tid] = (
                            float(row["fts_rank"]),
                            clean_snippet(row["match_snippet"]),
                        )

            where_parts: list[str] = []
            where_params: list[Any] = []
            if include_content:
                fts_topic_ids = sorted(set(topic_fts) | set(concept_fts_by_topic))
                like_content_clause = """(
                    t.name LIKE ? ESCAPE '\\'
                    OR t.summary LIKE ? ESCAPE '\\'
                    OR t.tags LIKE ? ESCAPE '\\'
                    OR t.notes LIKE ? ESCAPE '\\'
                    OR EXISTS (
                        SELECT 1 FROM concepts cx
                        WHERE cx.topic_id = t.id
                        AND (
                            cx.title LIKE ? ESCAPE '\\'
                            OR cx.explanation LIKE ? ESCAPE '\\'
                            OR cx.study_markdown LIKE ? ESCAPE '\\'
                        )
                    )
                )"""
                where_params.extend([like_any] * 7)
                if fts_topic_ids:
                    placeholders = ",".join("?" for _ in fts_topic_ids)
                    where_parts.append(f"(t.id IN ({placeholders}) OR {like_content_clause})")
                    where_params = [*fts_topic_ids, *where_params]
                else:
                    where_parts.append(like_content_clause)
            else:
                where_parts.append("t.name LIKE ? ESCAPE '\\'")
                where_params.append(like_any)

            if subject_id is not None:
                where_parts.append("t.subject_id = ?")
                where_params.append(subject_id)
            if needs_review:
                where_parts.append(
                    "EXISTS (SELECT 1 FROM concepts cx WHERE cx.topic_id = t.id AND cx.mastery = 'learning')"
                )

            sql = f"""
                SELECT
                    t.*,
                    s.name AS subject_name,
                    s.color AS subject_color,
                    COUNT(DISTINCT c.id) AS concept_count,
                    COUNT(DISTINCT CASE WHEN c.mastery = 'mastered' THEN c.id END) AS mastered_count,
                    COUNT(DISTINCT CASE WHEN c.mastery = 'learning' THEN c.id END) AS learning_count,
                    COUNT(DISTINCT r.id) AS resource_count,
                    COUNT(DISTINCT l.id) AS log_count,
                    MAX(l.learned_date) AS last_learned_date,
                    CASE
                        WHEN LOWER(t.name) = LOWER(?) THEN 0
                        WHEN LOWER(t.name) LIKE LOWER(?) ESCAPE '\\' THEN 1
                        WHEN LOWER(t.name) LIKE LOWER(?) ESCAPE '\\' THEN 2
                        ELSE 3
                    END AS match_rank
                FROM topics t
                JOIN subjects s ON s.id = t.subject_id
                LEFT JOIN concepts c ON c.topic_id = t.id
                LEFT JOIN resources r ON r.topic_id = t.id
                LEFT JOIN daily_logs l ON l.topic_id = t.id
                WHERE {' AND '.join(where_parts)}
                GROUP BY t.id
                ORDER BY match_rank ASC, t.name COLLATE NOCASE ASC
            """
            full_params = [cleaned, like_prefix, like_any, *where_params]
            rows = conn.execute(sql, full_params).fetchall()

        results: list[dict[str, Any]] = []
        for r in rows:
            item = dict(r)
            tid = int(item["id"])
            t_hit = topic_fts.get(tid)
            c_hit = concept_fts_by_topic.get(tid)
            t_rank = t_hit[0] if t_hit else 0.0
            c_rank = c_hit[0] if c_hit else 0.0
            item["match_snippet"] = (t_hit[1] if t_hit and t_hit[1] else "") or (
                c_hit[1] if c_hit and c_hit[1] else ""
            )
            item["_fts_score"] = min(t_rank, c_rank)
            results.append(item)

        if include_content and fts_query:
            results.sort(key=lambda item: (item["match_rank"], item["_fts_score"], item["name"].lower()))
        for item in results:
            item.pop("_fts_score", None)
        return results

    def search_all(self, query: str, mastery: str | None = None) -> dict[str, Any]:
        """Search across topics, concepts, subjects, and daily logs using FTS5 + mastery filters."""
        cleaned = (query or "").strip()
        clean_mastery = (mastery or "").strip().lower()
        if clean_mastery and clean_mastery not in VALID_MASTERY:
            raise ValidationError(
                f"Invalid mastery filter '{mastery}'. Must be one of: {', '.join(VALID_MASTERY)}."
            )

        if not cleaned and not clean_mastery:
            return {"query": "", "topics": [], "concepts": [], "logs": [], "subjects": []}

        self.sync_notes_from_disk()  # type: ignore[attr-defined]

        if not cleaned and clean_mastery:
            with self._connect() as conn:  # type: ignore[attr-defined]
                topics_by_mastery = self.list_topics(needs_review=(clean_mastery == "learning"))
                if clean_mastery != "learning":
                    mastery_topic_ids = {
                        r["topic_id"]
                        for r in conn.execute(
                            "SELECT DISTINCT topic_id FROM concepts WHERE mastery = ?",
                            (clean_mastery,),
                        ).fetchall()
                    }
                    topics_by_mastery = [t for t in self.list_topics() if t["id"] in mastery_topic_ids]
                concepts = [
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
                        WHERE c.mastery = ?
                        ORDER BY c.updated_at ASC, c.title COLLATE NOCASE ASC
                        LIMIT 100
                        """,
                        (clean_mastery,),
                    ).fetchall()
                ]
            return {
                "query": "",
                "mastery": clean_mastery,
                "topics": topics_by_mastery,
                "related_topics_by_content": [],
                "concepts": concepts,
                "logs": [],
                "subjects": [],
            }

        like_any = f"%{escape_like(cleaned)}%"
        fts_query = build_fts_query(cleaned)
        needs_rev = clean_mastery == "learning"
        topics_by_name = self.search_topics(
            cleaned,
            include_content=False,
            needs_review=needs_rev,
            _sync_disk=False,
        )
        topics_expanded = self.search_topics(
            cleaned,
            include_content=True,
            needs_review=needs_rev,
            _sync_disk=False,
        )
        seen_topic_ids = {t["id"] for t in topics_by_name}
        extra_topics = [t for t in topics_expanded if t["id"] not in seen_topic_ids]

        with self._connect() as conn:  # type: ignore[attr-defined]
            concept_fts = self._fts_lookup(
                conn,
                """
                SELECT
                    rowid AS doc_id,
                    bm25(concepts_fts, 4.0, 2.0, 1.0, 1.0) AS fts_rank,
                    snippet(concepts_fts, -1, '', '', ' ... ', 16) AS match_snippet
                FROM concepts_fts
                WHERE concepts_fts MATCH ?
                """,
                fts_query,
            )
            log_fts = self._fts_lookup(
                conn,
                """
                SELECT
                    rowid AS doc_id,
                    bm25(daily_logs_fts, 3.0, 1.0, 2.0) AS fts_rank,
                    snippet(daily_logs_fts, -1, '', '', ' ... ', 16) AS match_snippet
                FROM daily_logs_fts
                WHERE daily_logs_fts MATCH ?
                """,
                fts_query,
            )
            subject_fts = self._fts_lookup(
                conn,
                """
                SELECT rowid AS doc_id, bm25(subjects_fts, 3.0, 1.0) AS fts_rank, '' AS match_snippet
                FROM subjects_fts
                WHERE subjects_fts MATCH ?
                """,
                fts_query,
            )

            c_like = (
                "(c.title LIKE ? ESCAPE '\\' OR c.explanation LIKE ? ESCAPE '\\' "
                "OR c.example LIKE ? ESCAPE '\\' OR c.study_markdown LIKE ? ESCAPE '\\')"
            )
            c_where = (
                f"(c.id IN ({','.join('?' for _ in concept_fts)}) OR {c_like})"
                if concept_fts
                else c_like
            )
            c_params: list[Any] = [like_any, *concept_fts.keys(), like_any, like_any, like_any, like_any]
            if clean_mastery:
                c_where = f"({c_where}) AND c.mastery = ?"
                c_params.append(clean_mastery)
            concepts = [
                dict(r)
                for r in conn.execute(
                    f"""
                    SELECT
                        c.*,
                        t.name AS topic_name,
                        t.subject_id,
                        s.name AS subject_name,
                        s.color AS subject_color,
                        CASE WHEN LOWER(c.title) LIKE LOWER(?) ESCAPE '\\' THEN 0 ELSE 1 END AS title_rank
                    FROM concepts c
                    JOIN topics t ON t.id = c.topic_id
                    JOIN subjects s ON s.id = t.subject_id
                    WHERE {c_where}
                    ORDER BY title_rank ASC, c.title COLLATE NOCASE ASC
                    LIMIT 50
                    """,
                    c_params,
                ).fetchall()
            ]
            for c_item in concepts:
                hit = concept_fts.get(int(c_item["id"]))
                c_item["match_snippet"] = hit[1] if hit else ""
                c_item["_score"] = hit[0] if hit else 0.0
            if concept_fts:
                concepts.sort(
                    key=lambda item: (item["title_rank"], item["_score"], item["title"].lower())
                )
            for c_item in concepts:
                c_item.pop("title_rank", None)
                c_item.pop("_score", None)

            l_like = (
                "l.title LIKE ? ESCAPE '\\' OR l.notes LIKE ? ESCAPE '\\' "
                "OR l.concepts_summary LIKE ? ESCAPE '\\'"
            )
            l_where = (
                f"(l.id IN ({','.join('?' for _ in log_fts)}) OR {l_like})"
                if log_fts
                else l_like
            )
            l_params = [*log_fts.keys(), like_any, like_any, like_any]
            logs = [
                dict(r)
                for r in conn.execute(
                    f"""
                    SELECT
                        l.*,
                        t.name AS topic_name,
                        t.subject_id,
                        s.name AS subject_name,
                        s.color AS subject_color
                    FROM daily_logs l
                    JOIN topics t ON t.id = l.topic_id
                    JOIN subjects s ON s.id = t.subject_id
                    WHERE {l_where}
                    ORDER BY l.learned_date DESC, l.id DESC
                    LIMIT 50
                    """,
                    l_params,
                ).fetchall()
            ]
            for l_item in logs:
                hit = log_fts.get(int(l_item["id"]))
                l_item["match_snippet"] = hit[1] if hit else ""
                l_item["_score"] = hit[0] if hit else 0.0
            if log_fts:
                logs.sort(
                    key=lambda item: (
                        item["_score"],
                        -int(item["learned_date"].replace("-", "")),
                        -int(item["id"]),
                    )
                )
            for l_item in logs:
                l_item.pop("_score", None)

            s_like = "name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\'"
            s_where = (
                f"(id IN ({','.join('?' for _ in subject_fts)}) OR {s_like})"
                if subject_fts
                else s_like
            )
            subjects = [
                dict(r)
                for r in conn.execute(
                    f"SELECT * FROM subjects WHERE {s_where} ORDER BY name COLLATE NOCASE ASC",
                    [*subject_fts.keys(), like_any, like_any],
                ).fetchall()
            ]

        return {
            "query": cleaned,
            "topics": topics_by_name,
            "related_topics_by_content": extra_topics,
            "concepts": concepts,
            "logs": logs,
            "subjects": subjects,
        }

    def get_topic(self, topic_id: int) -> dict[str, Any]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute(
                """
                SELECT
                    t.*,
                    s.name AS subject_name,
                    s.color AS subject_color
                FROM topics t
                JOIN subjects s ON s.id = t.subject_id
                WHERE t.id = ?
                """,
                (topic_id,),
            ).fetchone()
            if row is None:
                raise NotFoundError(f"Topic {topic_id} not found.")
            topic = dict(row)

            if topic.get("note_file"):
                loaded = self._read_note_with_stat(topic["note_file"])  # type: ignore[attr-defined]
                if loaded is not None:
                    disk_text, mtime_ns, size = loaded
                    if disk_text != topic["notes"]:
                        topic["notes"] = disk_text
                        conn.execute(
                            "UPDATE topics SET notes = ?, note_mtime_ns = ?, note_size = ? WHERE id = ?",
                            (disk_text, mtime_ns, size, topic_id),
                        )
                    elif mtime_ns != topic.get("note_mtime_ns") or size != topic.get("note_size"):
                        conn.execute(
                            "UPDATE topics SET note_mtime_ns = ?, note_size = ? WHERE id = ?",
                            (mtime_ns, size, topic_id),
                        )
                topic["abs_note_path"] = str(self.resolve_note_path(topic["note_file"]))  # type: ignore[attr-defined]
            else:
                topic["abs_note_path"] = ""

            raw_concepts = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT c.*, l.learned_date AS log_date
                    FROM concepts c
                    LEFT JOIN daily_logs l ON l.id = c.daily_log_id
                    WHERE c.topic_id = ?
                    ORDER BY c.created_at ASC, c.id ASC
                    """,
                    (topic_id,),
                ).fetchall()
            ]
            for c in raw_concepts:
                if c.get("note_file"):
                    loaded_c = self._read_note_with_stat(c["note_file"])  # type: ignore[attr-defined]
                    if loaded_c is not None:
                        disk_c, mtime_ns, size = loaded_c
                        if disk_c != c["study_markdown"]:
                            c["study_markdown"] = disk_c
                            conn.execute(
                                "UPDATE concepts SET study_markdown = ?, note_mtime_ns = ?, note_size = ? WHERE id = ?",
                                (disk_c, mtime_ns, size, c["id"]),
                            )
                        elif mtime_ns != c.get("note_mtime_ns") or size != c.get("note_size"):
                            conn.execute(
                                "UPDATE concepts SET note_mtime_ns = ?, note_size = ? WHERE id = ?",
                                (mtime_ns, size, c["id"]),
                            )
                    c["abs_note_path"] = str(self.resolve_note_path(c["note_file"]))  # type: ignore[attr-defined]
                else:
                    c["abs_note_path"] = ""
                c["has_markdown"] = bool(c.get("note_file") or (c.get("study_markdown") or "").strip())
                c["highlights"] = []
            if raw_concepts:
                concept_ids = [int(c["id"]) for c in raw_concepts]
                placeholders = ",".join("?" for _ in concept_ids)
                ch_rows = conn.execute(
                    f"""
                    SELECT * FROM note_highlights
                    WHERE target_type = 'concept' AND target_id IN ({placeholders})
                    ORDER BY
                        CASE WHEN start_offset >= 0 THEN 0 ELSE 1 END ASC,
                        start_offset ASC,
                        created_at ASC,
                        id ASC
                    """,
                    concept_ids,
                ).fetchall()
                by_concept: dict[int, list[dict[str, Any]]] = {}
                for h_row in ch_rows:
                    by_concept.setdefault(int(h_row["target_id"]), []).append(dict(h_row))
                for c in raw_concepts:
                    c["highlights"] = by_concept.get(int(c["id"]), [])
            topic["concepts"] = raw_concepts
            topic["highlights"] = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT * FROM note_highlights
                    WHERE target_type = 'topic' AND target_id = ?
                    ORDER BY
                        CASE WHEN start_offset >= 0 THEN 0 ELSE 1 END ASC,
                        start_offset ASC,
                        created_at ASC,
                        id ASC
                    """,
                    (topic_id,),
                ).fetchall()
            ]
            topic["resources"] = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM resources WHERE topic_id = ? ORDER BY created_at DESC, id DESC",
                    (topic_id,),
                ).fetchall()
            ]
            topic["related_topics"] = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT
                        t2.id,
                        t2.name,
                        t2.summary,
                        t2.subject_id,
                        s2.name AS subject_name,
                        s2.color AS subject_color,
                        tr.relation_note,
                        tr.created_at AS linked_at
                    FROM topic_relations tr
                    JOIN topics t2 ON t2.id = CASE
                        WHEN tr.topic_id = ? THEN tr.related_topic_id
                        ELSE tr.topic_id
                    END
                    JOIN subjects s2 ON s2.id = t2.subject_id
                    WHERE tr.topic_id = ? OR tr.related_topic_id = ?
                    ORDER BY s2.name COLLATE NOCASE ASC, t2.name COLLATE NOCASE ASC
                    """,
                    (topic_id, topic_id, topic_id),
                ).fetchall()
            ]
            topic["logs"] = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT * FROM daily_logs
                    WHERE topic_id = ?
                    ORDER BY learned_date DESC, id DESC
                    """,
                    (topic_id,),
                ).fetchall()
            ]
            return topic

    def find_topic_by_name(self, name: str, subject_id: int | None = None) -> dict[str, Any] | None:
        clean_name = (name or "").strip()
        if not clean_name:
            return None
        with self._connect() as conn:  # type: ignore[attr-defined]
            if subject_id is not None:
                row = conn.execute(
                    "SELECT id FROM topics WHERE subject_id = ? AND name = ? COLLATE NOCASE",
                    (subject_id, clean_name),
                ).fetchone()
            else:
                row = conn.execute(
                    "SELECT id FROM topics WHERE name = ? COLLATE NOCASE ORDER BY id ASC LIMIT 1",
                    (clean_name,),
                ).fetchone()
        return self.get_topic(int(row["id"])) if row is not None else None

    def create_topic(
        self,
        subject_id: int,
        name: str,
        summary: str = "",
        notes: str = "",
        tags: str | list[str] | None = "",
        create_note_file: bool = False,
        note_filename: str | None = None,
        uploaded_filename: str | None = None,
    ) -> dict[str, Any]:
        clean_notes = "" if notes is None else notes
        if not isinstance(clean_notes, str):
            raise ValidationError("Topic notes must be text.")
        clean_upload_name = (uploaded_filename or "").strip()
        if clean_upload_name:
            self.validate_uploaded_note_file(clean_upload_name, clean_notes, require_non_empty=True)  # type: ignore[attr-defined]
        elif "\x00" in clean_notes:
            raise ValidationError("Topic notes cannot contain null bytes.")

        clean_name = self._require_non_empty(name, "Topic name")  # type: ignore[attr-defined]
        subj = self.get_subject(subject_id)  # type: ignore[attr-defined]
        effective_note_filename = (note_filename or "").strip() or None
        if effective_note_filename is None and clean_upload_name and create_note_file:
            effective_note_filename = self._uploaded_note_default_target(clean_upload_name)  # type: ignore[attr-defined]

        if effective_note_filename:
            self._resolve_explicit_note_relpath(  # type: ignore[attr-defined]
                effective_note_filename,
                default_dir_parts=(subj["name"],),
                subject_id=subject_id,
            )
        clean_summary = (summary or "").strip()
        clean_tags = normalize_tags(tags)
        ts = now_iso()
        with self._connect() as conn:  # type: ignore[attr-defined]
            try:
                cur = conn.execute(
                    """
                    INSERT INTO topics (subject_id, name, summary, notes, tags, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (subject_id, clean_name, clean_summary, clean_notes, clean_tags, ts, ts),
                )
            except sqlite3.IntegrityError as exc:
                raise ValidationError(f"Topic '{clean_name}' already exists in this subject.") from exc
            topic_id = int(cur.lastrowid)
        if create_note_file or effective_note_filename:
            initial = clean_notes or f"# {clean_name}\n\n## Overview\n\n"
            self.save_topic_markdown(topic_id, initial, filename=effective_note_filename)  # type: ignore[attr-defined]
        return self.get_topic(topic_id)

    def _get_or_create_topic_in_conn(
        self,
        conn: sqlite3.Connection,
        subject_id: int,
        name: str,
        *,
        summary: str = "",
        notes: str = "",
        tags: str | list[str] | None = "",
        ts: str | None = None,
    ) -> tuple[int, str]:
        clean_name = self._require_non_empty(name, "Topic name")  # type: ignore[attr-defined]
        existing = conn.execute(
            "SELECT id, name FROM topics WHERE subject_id = ? AND name = ? COLLATE NOCASE",
            (subject_id, clean_name),
        ).fetchone()
        if existing is not None:
            return int(existing["id"]), str(existing["name"])
        resolved_ts = ts or now_iso()
        try:
            cur = conn.execute(
                """
                INSERT INTO topics (subject_id, name, summary, notes, tags, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    subject_id,
                    clean_name,
                    (summary or "").strip(),
                    notes or "",
                    normalize_tags(tags),
                    resolved_ts,
                    resolved_ts,
                ),
            )
        except sqlite3.IntegrityError as exc:
            raise ValidationError(f"Topic '{clean_name}' already exists in this subject.") from exc
        return int(cur.lastrowid), clean_name

    def get_or_create_topic(
        self,
        subject_id: int,
        name: str,
        summary: str = "",
        notes: str = "",
        tags: str | list[str] | None = "",
    ) -> dict[str, Any]:
        clean_name = self._require_non_empty(name, "Topic name")  # type: ignore[attr-defined]
        existing = self.find_topic_by_name(clean_name, subject_id=subject_id)
        if existing is not None:
            return existing
        return self.create_topic(subject_id, clean_name, summary=summary, notes=notes, tags=tags)

    def update_topic(
        self,
        topic_id: int,
        subject_id: int | None = None,
        name: str | None = None,
        summary: str | None = None,
        notes: str | None = None,
        tags: str | list[str] | None = None,
    ) -> dict[str, Any]:
        current = self.get_topic(topic_id)
        new_subject_id = subject_id if subject_id is not None else current["subject_id"]
        if new_subject_id != current["subject_id"]:
            self.get_subject(new_subject_id)  # type: ignore[attr-defined]
        new_name = (
            self._require_non_empty(name, "Topic name")  # type: ignore[attr-defined]
            if name is not None
            else current["name"]
        )
        new_summary = summary.strip() if summary is not None else current["summary"]
        new_notes = notes if notes is not None else current["notes"]
        new_tags = normalize_tags(tags) if tags is not None else current["tags"]
        ts = now_iso()

        with self._connect() as conn:  # type: ignore[attr-defined]
            try:
                conn.execute(
                    """
                    UPDATE topics
                    SET subject_id = ?, name = ?, summary = ?, notes = ?, tags = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (new_subject_id, new_name, new_summary, new_notes, new_tags, ts, topic_id),
                )
            except sqlite3.IntegrityError as exc:
                raise ValidationError(
                    f"Topic '{new_name}' already exists in the selected subject."
                ) from exc
        if notes is not None and current.get("note_file"):
            _, mtime_ns, size = self._write_note_file(current["note_file"], new_notes)  # type: ignore[attr-defined]
            with self._connect() as conn:  # type: ignore[attr-defined]
                conn.execute(
                    "UPDATE topics SET note_mtime_ns = ?, note_size = ? WHERE id = ?",
                    (mtime_ns, size, topic_id),
                )
        return self.get_topic(topic_id)

    def delete_topic(self, topic_id: int) -> None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute("SELECT note_file FROM topics WHERE id = ?", (topic_id,)).fetchone()
            if row is None:
                raise NotFoundError(f"Topic {topic_id} not found.")
            topic_file = str(row["note_file"] or "")
            concept_files = [
                str(r["note_file"])
                for r in conn.execute(
                    "SELECT note_file FROM concepts WHERE topic_id = ? AND note_file != ''",
                    (topic_id,),
                ).fetchall()
            ]
            conn.execute(
                """
                DELETE FROM note_highlights
                WHERE (target_type = 'topic' AND target_id = ?)
                   OR (
                       target_type = 'concept'
                       AND target_id IN (SELECT id FROM concepts WHERE topic_id = ?)
                   )
                """,
                (topic_id, topic_id),
            )
            conn.execute("DELETE FROM topics WHERE id = ?", (topic_id,))
        self._delete_note_file_if_unreferenced([topic_file, *concept_files])  # type: ignore[attr-defined]

    def add_resource(
        self,
        topic_id: int,
        title: str,
        url: str = "",
        kind: str = "note",
        notes: str = "",
    ) -> dict[str, Any]:
        clean_title = self._require_non_empty(title, "Resource title")  # type: ignore[attr-defined]
        if kind not in VALID_RESOURCE_KINDS:
            raise ValidationError(
                f"Invalid resource kind '{kind}'. Expected one of {VALID_RESOURCE_KINDS}."
            )
        self.get_topic(topic_id)
        ts = now_iso()
        with self._connect() as conn:  # type: ignore[attr-defined]
            cur = conn.execute(
                """
                INSERT INTO resources (topic_id, title, url, kind, notes, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (topic_id, clean_title, (url or "").strip(), kind, (notes or "").strip(), ts),
            )
            self._touch_topic(conn, topic_id, ts)  # type: ignore[attr-defined]
            row = conn.execute("SELECT * FROM resources WHERE id = ?", (cur.lastrowid,)).fetchone()
            return dict(row)

    def delete_resource(self, resource_id: int) -> None:
        with self._connect() as conn:  # type: ignore[attr-defined]
            row = conn.execute("SELECT topic_id FROM resources WHERE id = ?", (resource_id,)).fetchone()
            if row is None:
                raise NotFoundError(f"Resource {resource_id} not found.")
            conn.execute("DELETE FROM resources WHERE id = ?", (resource_id,))
            self._touch_topic(conn, row["topic_id"])  # type: ignore[attr-defined]

    def link_related_topics(
        self,
        topic_id: int,
        related_topic_id: int,
        relation_note: str = "",
    ) -> None:
        if topic_id == related_topic_id:
            raise ValidationError("A topic cannot be linked to itself.")
        self.get_topic(topic_id)
        self.get_topic(related_topic_id)
        a, b = sorted((topic_id, related_topic_id))
        ts = now_iso()
        with self._connect() as conn:  # type: ignore[attr-defined]
            conn.execute(
                """
                INSERT INTO topic_relations (topic_id, related_topic_id, relation_note, created_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(topic_id, related_topic_id)
                DO UPDATE SET relation_note = excluded.relation_note
                """,
                (a, b, (relation_note or "").strip(), ts),
            )
            self._touch_topic(conn, topic_id, ts)  # type: ignore[attr-defined]
            self._touch_topic(conn, related_topic_id, ts)  # type: ignore[attr-defined]

    def unlink_related_topics(self, topic_id: int, related_topic_id: int) -> None:
        a, b = sorted((topic_id, related_topic_id))
        with self._connect() as conn:  # type: ignore[attr-defined]
            cur = conn.execute(
                "DELETE FROM topic_relations WHERE topic_id = ? AND related_topic_id = ?",
                (a, b),
            )
            if cur.rowcount == 0:
                raise NotFoundError("Topic link not found.")
