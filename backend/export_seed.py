"""JSON/Markdown export utilities and empty-database starter seeding."""

from __future__ import annotations

import datetime as dt
import re
from pathlib import Path
from typing import Any

from .config import VALID_MASTERY, VALID_RESOURCE_KINDS
from .exceptions import ValidationError
from .external_time import audit_now_iso, today_str, validate_date
from .utils import normalize_tags, slugify_filename


class ExportSeedMixin:
    """Export knowledge base archives and optionally seed example entries."""

    def export_json(self) -> dict[str, Any]:
        subjects = self.list_subjects()  # type: ignore[attr-defined]
        topics = [self.get_topic(t["id"]) for t in self.list_topics()]  # type: ignore[attr-defined]
        days = [self.get_day_overview(d["date"]) for d in self.list_learning_days(limit=10000)]  # type: ignore[attr-defined]
        return {
            "exported_at": audit_now_iso(),
            "subjects": subjects,
            "topics": topics,
            "daily_logs": days,
        }

    def export_markdown(self, output_dir: str | Path) -> dict[str, Any]:
        """Export all subjects, topics, concepts, and daily logs to Markdown files."""
        root = Path(output_dir)
        subjects_dir = root / "subjects"
        daily_dir = root / "daily"
        subjects_dir.mkdir(parents=True, exist_ok=True)
        daily_dir.mkdir(parents=True, exist_ok=True)

        topic_files = 0
        daily_files = 0

        for subject in self.list_subjects():  # type: ignore[attr-defined]
            subj_path = subjects_dir / slugify_filename(subject["name"])
            subj_path.mkdir(parents=True, exist_ok=True)
            for topic_summary in self.list_topics(subject_id=subject["id"]):  # type: ignore[attr-defined]
                topic = self.get_topic(topic_summary["id"])  # type: ignore[attr-defined]
                lines = [
                    f"# {topic['name']}",
                    "",
                    f"- **Subject:** {topic['subject_name']}",
                    f"- **Tags:** {topic['tags'] or 'None'}",
                    f"- **Last Updated:** {topic['updated_at']}",
                    "",
                ]
                if topic["summary"]:
                    lines.extend(["## Summary", "", topic["summary"], ""])
                if topic["notes"]:
                    lines.extend(["## Notes", "", topic["notes"], ""])
                if topic["concepts"]:
                    lines.extend(["## Concepts", ""])
                    for c in topic["concepts"]:
                        lines.append(f"### {c['title']} ({c['mastery']})")
                        lines.append("")
                        if c["explanation"]:
                            lines.extend([c["explanation"], ""])
                        if c.get("study_markdown"):
                            lines.extend([c["study_markdown"], ""])
                        if c["example"]:
                            lines.extend(["```", c["example"], "```", ""])
                if topic["resources"]:
                    lines.extend(["## Related Resources", ""])
                    for r in topic["resources"]:
                        url_part = f" — {r['url']}" if r["url"] else ""
                        note_part = f": {r['notes']}" if r["notes"] else ""
                        lines.append(f"- [{r['kind']}] **{r['title']}**{url_part}{note_part}")
                    lines.append("")
                if topic["related_topics"]:
                    lines.extend(["## Related Topics", ""])
                    for rt in topic["related_topics"]:
                        rel = f" ({rt['relation_note']})" if rt["relation_note"] else ""
                        lines.append(f"- {rt['subject_name']} / **{rt['name']}**{rel}")
                    lines.append("")
                if topic["logs"]:
                    lines.extend(["## Learning Log History", ""])
                    for log in topic["logs"]:
                        mins = f" ({log['duration_minutes']} min)" if log["duration_minutes"] is not None else ""
                        lines.append(f"- **{log['learned_date']}**: {log['title']}{mins}")
                        if log["notes"]:
                            lines.append(f"  - {log['notes']}")
                    lines.append("")

                target_file = subj_path / f"{slugify_filename(topic['name'])}.md"
                target_file.write_text("\n".join(lines), encoding="utf-8")
                topic_files += 1

        for day_item in self.list_learning_days(limit=10000):  # type: ignore[attr-defined]
            overview = self.get_day_overview(day_item["date"])  # type: ignore[attr-defined]
            lines = [f"# Learning Log — {overview['date']}", ""]
            for log in overview["logs"]:
                mins = f" · {log['duration_minutes']} min" if log["duration_minutes"] is not None else ""
                lines.append(f"## [{log['subject_name']}] {log['topic_name']} — {log['title']}{mins}")
                lines.append("")
                if log["notes"]:
                    lines.extend([log["notes"], ""])
                if log["concepts_summary"]:
                    lines.extend([f"**Concepts:** {log['concepts_summary']}", ""])
                if log["linked_concepts"]:
                    lines.append("**Added Concepts:**")
                    for c in log["linked_concepts"]:
                        lines.append(f"- **{c['title']}**: {c['explanation']}")
                    lines.append("")
            if overview["standalone_concepts"]:
                lines.extend(["## Standalone Concepts Added", ""])
                for c in overview["standalone_concepts"]:
                    expl = f": {c['explanation']}" if c["explanation"] else ""
                    lines.append(
                        f"- [{c['subject_name']} / {c['topic_name']}] **{c['title']}** ({c['mastery']}){expl}"
                    )
                lines.append("")
            target_file = daily_dir / f"{overview['date']}.md"
            target_file.write_text("\n".join(lines), encoding="utf-8")
            daily_files += 1

        return {
            "output_dir": str(root),
            "topic_files": topic_files,
            "daily_files": daily_files,
        }

    def seed_sample_data(self) -> dict[str, Any]:
        """Populate starter examples only when the knowledge base is empty."""
        if self.list_subjects():  # type: ignore[attr-defined]
            raise ValidationError("Knowledge base already contains data. Sample seed is only for an empty DB.")

        today = dt.date.fromisoformat(today_str())
        yesterday = (today - dt.timedelta(days=1)).isoformat()
        three_days_ago = (today - dt.timedelta(days=3)).isoformat()
        today_iso = today.isoformat()

        cs = self.create_subject(  # type: ignore[attr-defined]
            "Computer Science",
            "Algorithms, data structures, systems, and software architecture.",
            "#2f6b5d",
        )
        math = self.create_subject(  # type: ignore[attr-defined]
            "Mathematics",
            "Linear algebra, probability, and calculus concepts.",
            "#5a8f82",
        )
        sys_design = self.create_subject(  # type: ignore[attr-defined]
            "System Design",
            "Distributed systems, databases, caching, and scalability.",
            "#c89b54",
        )

        graphs = self.create_topic(  # type: ignore[attr-defined]
            cs["id"],
            "Graph Algorithms",
            summary="Traversals, shortest paths, topological ordering, and connectivity.",
            notes="### Key Mental Model\nRepresent graphs with **adjacency lists** for sparse graphs (`O(V + E)` memory).\n\n- Use **BFS** for unweighted shortest paths\n- Use **Dijkstra** for non-negative weighted shortest paths\n- Use **Kahn's algorithm** or DFS post-order for DAG topological sort",
            tags="algorithms, graphs, interview-prep",
        )
        dp = self.create_topic(  # type: ignore[attr-defined]
            cs["id"],
            "Dynamic Programming",
            summary="Breaking overlapping subproblems into state transitions and memoization.",
            notes="1. Define the **state** clearly\n2. Write the **recurrence relation**\n3. Identify **base cases**\n4. Optimize space when only the previous row/state is needed",
            tags="algorithms, optimization",
        )
        lin_alg = self.create_topic(  # type: ignore[attr-defined]
            math["id"],
            "Eigenvalues & Eigenvectors",
            summary="Directions that stay invariant under a linear transformation.",
            notes="For square matrix $A$, vector $v \\neq 0$ is an eigenvector if:\n\n`A * v = lambda * v`\n\nUsed heavily in **PCA**, spectral clustering, and PageRank.",
            tags="linear-algebra, ml-foundations",
        )
        indexing = self.create_topic(  # type: ignore[attr-defined]
            sys_design["id"],
            "Database Indexing",
            summary="B-Trees, LSM-Trees, composite indexes, and query selectivity.",
            notes="- **B-Tree** excels at range scans and point lookups\n- **LSM-Tree** optimizes write-heavy workloads via append-only SSTables\n- Remember the **leftmost prefix rule** for composite indexes",
            tags="databases, storage, performance",
        )

        self.add_concept(  # type: ignore[attr-defined]
            graphs["id"],
            "Dijkstra's Algorithm",
            explanation="Greedy single-source shortest path algorithm using a min-priority queue for graphs with non-negative edge weights.",
            example="heapq.heappush(pq, (dist + w, neighbor))",
            mastery="familiar",
        )
        self.add_concept(  # type: ignore[attr-defined]
            graphs["id"],
            "Topological Sort (Kahn's Algorithm)",
            explanation="Orders vertices of a DAG by repeatedly popping nodes with in-degree 0 and decrementing neighbors' in-degrees.",
            mastery="mastered",
        )
        self.add_concept(  # type: ignore[attr-defined]
            dp["id"],
            "Memoization vs Tabulation",
            explanation="Memoization is top-down recursive caching; tabulation is bottom-up iterative filling of the DP table.",
            mastery="familiar",
        )
        self.add_concept(  # type: ignore[attr-defined]
            lin_alg["id"],
            "Spectral Theorem",
            explanation="Every real symmetric matrix can be orthogonally diagonalized with real eigenvalues.",
            mastery="learning",
        )
        self.add_concept(  # type: ignore[attr-defined]
            indexing["id"],
            "Covering Index",
            explanation="An index that contains all columns needed by a query, avoiding extra table heap lookups.",
            mastery="familiar",
        )

        self.add_resource(  # type: ignore[attr-defined]
            graphs["id"],
            "CP-Algorithms: Dijkstra",
            url="https://cp-algorithms.com/graph/dijkstra.html",
            kind="article",
            notes="Clear proof and sparse graph complexity breakdown.",
        )
        self.add_resource(  # type: ignore[attr-defined]
            indexing["id"],
            "Use The Index, Luke",
            url="https://use-the-index-luke.com/",
            kind="book",
            notes="Best practical guide on B-tree traversal and composite index ordering.",
        )

        self.link_related_topics(graphs["id"], dp["id"], "DAG shortest paths use DP over topological order")  # type: ignore[attr-defined]
        self.link_related_topics(graphs["id"], lin_alg["id"], "Graph Laplacians & PageRank eigenvectors")  # type: ignore[attr-defined]

        self.create_daily_log(  # type: ignore[attr-defined]
            learned_date=three_days_ago,
            topic_id=lin_alg["id"],
            title="Derived characteristic polynomial for 2x2 matrices",
            notes="Practiced solving `det(A - lambda*I) = 0` and connected eigenvalues to PCA variance directions.",
            concepts_summary="Characteristic equation, Trace = sum of eigenvalues",
            duration_minutes=45,
        )
        self.create_daily_log(  # type: ignore[attr-defined]
            learned_date=yesterday,
            topic_id=indexing["id"],
            title="Studied B+Tree leaf page splits & covering indexes",
            notes="Compared clustered vs secondary indexes and saw how `EXPLAIN ANALYZE` detects index-only scans.",
            concepts_summary="Clustered index, Index-only scan",
            duration_minutes=50,
        )
        self.create_daily_log(  # type: ignore[attr-defined]
            learned_date=today_iso,
            topic_id=graphs["id"],
            title="Implemented Dijkstra with lazy deletion in Python",
            notes="Skipped stale heap entries with `if d > dist[u]: continue` instead of decrease-key.",
            concepts_summary="Lazy deletion in priority queues",
            duration_minutes=40,
            new_concepts=[
                {
                    "title": "Lazy Deletion in Min-Heap",
                    "explanation": "Allow duplicate `(distance, node)` pairs in the heap and discard popped entries whose distance exceeds the best known `dist[node]`.",
                    "mastery": "mastered",
                }
            ],
        )

        return {"seeded": True, "subjects": 3, "topics": 4}

    @staticmethod
    def _extract_h1_title(markdown_text: str, fallback: str) -> str:
        for line in (markdown_text or "").splitlines():
            m = re.match(r"^\s*#\s+(.+?)\s*$", line)
            if m and m.group(1).strip():
                return m.group(1).strip()[:200]
        cleaned = re.sub(r"[-_]+", " ", fallback).strip()
        return cleaned or fallback

    def import_json(self, payload: dict[str, Any], *, replace: bool = False) -> dict[str, Any]:
        """Restore/merge subjects, topics, concepts, resources, relations, and daily logs from JSON."""
        if not isinstance(payload, dict):
            raise ValidationError("JSON backup must be an object.")
        if not any(isinstance(payload.get(k), list) for k in ("subjects", "topics", "daily_logs")):
            raise ValidationError(
                "Invalid JSON backup: expected 'subjects', 'topics', or 'daily_logs' array."
            )

        subjects_in = payload.get("subjects") or []
        topics_in = payload.get("topics") or []
        days_in = payload.get("daily_logs") or []
        if not (isinstance(subjects_in, list) and isinstance(topics_in, list) and isinstance(days_in, list)):
            raise ValidationError("Backup fields 'subjects', 'topics', and 'daily_logs' must be lists.")

        raw_logs: list[dict[str, Any]] = []
        for entry in days_in:
            if not isinstance(entry, dict):
                continue
            if isinstance(entry.get("logs"), list):
                fallback_date = str(entry.get("date") or "")
                for item in entry["logs"]:
                    if isinstance(item, dict):
                        copy_item = dict(item)
                        copy_item.setdefault("learned_date", fallback_date)
                        raw_logs.append(copy_item)
            elif "title" in entry or "learned_date" in entry:
                raw_logs.append(entry)

        # Pre-validate log dates, mastery, resource kinds, and durations before mutating anything.
        for t in topics_in:
            if not isinstance(t, dict):
                raise ValidationError("Each topic entry must be an object.")
            for c in t.get("concepts") or []:
                if isinstance(c, dict) and c.get("mastery"):
                    m_val = str(c["mastery"]).strip().lower()
                    if m_val not in VALID_MASTERY:
                        raise ValidationError(f"Invalid concept mastery '{c['mastery']}'.")
                if isinstance(c, dict) and c.get("learned_date"):
                    validate_date(str(c["learned_date"]))
                if isinstance(c, dict) and c.get("note_file"):
                    self.resolve_note_path(str(c["note_file"]))  # type: ignore[attr-defined]
            for r in t.get("resources") or []:
                if isinstance(r, dict) and r.get("kind"):
                    k_val = str(r["kind"]).strip().lower()
                    if k_val not in VALID_RESOURCE_KINDS:
                        raise ValidationError(f"Invalid resource kind '{r['kind']}'.")
            if t.get("note_file"):
                self.resolve_note_path(str(t["note_file"]))  # type: ignore[attr-defined]

        for lg in raw_logs:
            if lg.get("learned_date"):
                validate_date(str(lg["learned_date"]))
            self._parse_duration(lg.get("duration_minutes"))  # type: ignore[attr-defined]

        ts = audit_now_iso()
        counts = {
            "subjects_added": 0,
            "topics_added": 0,
            "concepts_added": 0,
            "resources_added": 0,
            "relations_added": 0,
            "logs_added": 0,
            "skipped_existing": 0,
        }

        with self._connect() as conn:  # type: ignore[attr-defined]
            if replace:
                conn.executescript(
                    """
                    DELETE FROM note_highlights;
                    DELETE FROM topic_relations;
                    DELETE FROM resources;
                    DELETE FROM concepts;
                    DELETE FROM daily_logs;
                    DELETE FROM topics;
                    DELETE FROM subjects;
                    """
                )

            subj_map: dict[str, int] = {
                str(r["name"]).lower(): int(r["id"])
                for r in conn.execute("SELECT id, name FROM subjects").fetchall()
            }
            topic_map: dict[tuple[int, str], int] = {
                (int(r["subject_id"]), str(r["name"]).lower()): int(r["id"])
                for r in conn.execute("SELECT id, subject_id, name FROM topics").fetchall()
            }

            def ensure_subject(raw_name: str, desc: str = "", color: str = "") -> int:
                clean = self._require_non_empty(raw_name, "Subject name")  # type: ignore[attr-defined]
                key = clean.lower()
                if key in subj_map:
                    return subj_map[key]
                sid, _ = self._get_or_create_subject_in_conn(  # type: ignore[attr-defined]
                    conn, clean, description=desc, color=color, ts=ts
                )
                subj_map[key] = sid
                counts["subjects_added"] += 1
                return sid

            def ensure_topic(
                sid: int,
                raw_name: str,
                *,
                summary: str = "",
                notes: str = "",
                tags: str = "",
                note_file: str = "",
            ) -> tuple[int, bool]:
                clean = self._require_non_empty(raw_name, "Topic name")  # type: ignore[attr-defined]
                key = (sid, clean.lower())
                if key in topic_map:
                    return topic_map[key], False
                safe_rel = ""
                mtime_ns = 0
                size = -1
                if note_file.strip():
                    target = self.resolve_note_path(note_file.strip())  # type: ignore[attr-defined]
                    safe_rel = target.relative_to(self.notes_dir.resolve()).as_posix()  # type: ignore[attr-defined]
                    exists_owner = conn.execute(
                        "SELECT id FROM topics WHERE note_file = ? COLLATE NOCASE "
                        "UNION ALL SELECT id FROM concepts WHERE note_file = ? COLLATE NOCASE",
                        (safe_rel, safe_rel),
                    ).fetchone()
                    if exists_owner is None and not target.exists() and notes:
                        _, mtime_ns, size = self._write_note_file(safe_rel, notes)  # type: ignore[attr-defined]
                    elif exists_owner is not None:
                        safe_rel = ""
                cur = conn.execute(
                    """
                    INSERT INTO topics (
                        subject_id, name, summary, notes, note_file,
                        note_mtime_ns, note_size, tags, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        sid,
                        clean,
                        summary.strip(),
                        notes,
                        safe_rel,
                        mtime_ns,
                        size,
                        normalize_tags(tags),
                        ts,
                        ts,
                    ),
                )
                tid = int(cur.lastrowid)
                topic_map[key] = tid
                counts["topics_added"] += 1
                return tid, True

            for s in subjects_in:
                if not isinstance(s, dict) or not str(s.get("name") or "").strip():
                    continue
                if str(s["name"]).strip().lower() in subj_map:
                    counts["skipped_existing"] += 1
                ensure_subject(
                    str(s["name"]),
                    str(s.get("description") or ""),
                    str(s.get("color") or ""),
                )

            pending_relations: list[tuple[int, str, str, str]] = []
            for t in topics_in:
                t_name = str(t.get("name") or "").strip()
                s_name = str(t.get("subject_name") or "General").strip() or "General"
                if not t_name:
                    continue
                sid = ensure_subject(
                    s_name,
                    color=str(t.get("subject_color") or ""),
                )
                tid, created_topic = ensure_topic(
                    sid,
                    t_name,
                    summary=str(t.get("summary") or ""),
                    notes=str(t.get("notes") or ""),
                    tags=str(t.get("tags") or ""),
                    note_file=str(t.get("note_file") or ""),
                )
                if not created_topic:
                    counts["skipped_existing"] += 1

                for hl in t.get("highlights") or []:
                    if not isinstance(hl, dict):
                        continue
                    q_text = str(hl.get("quote_text") or "")
                    if not q_text.strip():
                        continue
                    h_color = str(hl.get("color") or "amber").strip().lower() or "amber"
                    if h_color not in ("amber", "sage", "sky", "rose"):
                        h_color = "amber"
                    h_start = int(hl.get("start_offset", -1))
                    h_end = int(hl.get("end_offset", -1))
                    dup_h = conn.execute(
                        """
                        SELECT id FROM note_highlights
                        WHERE target_type = 'topic' AND target_id = ? AND quote_text = ?
                          AND start_offset = ? AND end_offset = ?
                        """,
                        (tid, q_text, h_start, h_end),
                    ).fetchone()
                    if dup_h is not None:
                        continue
                    conn.execute(
                        """
                        INSERT INTO note_highlights (
                            target_type, target_id, quote_text, prefix_context, suffix_context,
                            start_offset, end_offset, color, note, created_at, updated_at
                        )
                        VALUES ('topic', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            tid,
                            q_text,
                            str(hl.get("prefix_context") or "")[-120:],
                            str(hl.get("suffix_context") or "")[:120],
                            h_start,
                            h_end,
                            h_color,
                            str(hl.get("note") or "").strip()[:2000],
                            ts,
                            ts,
                        ),
                    )

                existing_concepts = {
                    str(r["title"]).lower(): int(r["id"])
                    for r in conn.execute("SELECT id, title FROM concepts WHERE topic_id = ?", (tid,)).fetchall()
                }
                for c in t.get("concepts") or []:
                    if not isinstance(c, dict):
                        continue
                    c_title = str(c.get("title") or "").strip()
                    if not c_title:
                        continue
                    if c_title.lower() in existing_concepts:
                        cid_existing = existing_concepts[c_title.lower()]
                        counts["skipped_existing"] += 1
                    else:
                        c_rel = ""
                        c_mtime = 0
                        c_size = -1
                        c_md = str(c.get("study_markdown") or "")
                        if c.get("note_file"):
                            target = self.resolve_note_path(str(c["note_file"]))  # type: ignore[attr-defined]
                            rel_cand = target.relative_to(self.notes_dir.resolve()).as_posix()  # type: ignore[attr-defined]
                            exists_owner = conn.execute(
                                "SELECT id FROM topics WHERE note_file = ? COLLATE NOCASE "
                                "UNION ALL SELECT id FROM concepts WHERE note_file = ? COLLATE NOCASE",
                                (rel_cand, rel_cand),
                            ).fetchone()
                            if exists_owner is None:
                                c_rel = rel_cand
                                if not target.exists() and c_md:
                                    _, c_mtime, c_size = self._write_note_file(c_rel, c_md)  # type: ignore[attr-defined]
                        mastery = str(c.get("mastery") or "learning").strip().lower()
                        l_date = validate_date(str(c["learned_date"])) if c.get("learned_date") else ""
                        cur_c = conn.execute(
                            """
                            INSERT INTO concepts (
                                topic_id, daily_log_id, title, explanation, example,
                                study_markdown, note_file, note_mtime_ns, note_size,
                                mastery, learned_date, created_at, updated_at
                            )
                            VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                tid,
                                c_title,
                                str(c.get("explanation") or "").strip(),
                                str(c.get("example") or "").strip(),
                                c_md,
                                c_rel,
                                c_mtime,
                                c_size,
                                mastery,
                                l_date,
                                ts,
                                ts,
                            ),
                        )
                        cid_existing = int(cur_c.lastrowid)
                        existing_concepts[c_title.lower()] = cid_existing
                        counts["concepts_added"] += 1

                    for chl in c.get("highlights") or []:
                        if not isinstance(chl, dict):
                            continue
                        cq_text = str(chl.get("quote_text") or "")
                        if not cq_text.strip():
                            continue
                        ch_color = str(chl.get("color") or "amber").strip().lower() or "amber"
                        if ch_color not in ("amber", "sage", "sky", "rose"):
                            ch_color = "amber"
                        ch_start = int(chl.get("start_offset", -1))
                        ch_end = int(chl.get("end_offset", -1))
                        dup_ch = conn.execute(
                            """
                            SELECT id FROM note_highlights
                            WHERE target_type = 'concept' AND target_id = ? AND quote_text = ?
                              AND start_offset = ? AND end_offset = ?
                            """,
                            (cid_existing, cq_text, ch_start, ch_end),
                        ).fetchone()
                        if dup_ch is not None:
                            continue
                        conn.execute(
                            """
                            INSERT INTO note_highlights (
                                target_type, target_id, quote_text, prefix_context, suffix_context,
                                start_offset, end_offset, color, note, created_at, updated_at
                            )
                            VALUES ('concept', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                cid_existing,
                                cq_text,
                                str(chl.get("prefix_context") or "")[-120:],
                                str(chl.get("suffix_context") or "")[:120],
                                ch_start,
                                ch_end,
                                ch_color,
                                str(chl.get("note") or "").strip()[:2000],
                                ts,
                                ts,
                            ),
                        )

                existing_res = {
                    (str(r["title"]).lower(), str(r["url"]))
                    for r in conn.execute("SELECT title, url FROM resources WHERE topic_id = ?", (tid,)).fetchall()
                }
                for res in t.get("resources") or []:
                    if not isinstance(res, dict):
                        continue
                    r_title = str(res.get("title") or "").strip()
                    if not r_title:
                        continue
                    r_url = str(res.get("url") or "").strip()
                    if (r_title.lower(), r_url) in existing_res:
                        counts["skipped_existing"] += 1
                        continue
                    r_kind = str(res.get("kind") or "note").strip().lower()
                    conn.execute(
                        """
                        INSERT INTO resources (topic_id, title, url, kind, notes, created_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (tid, r_title, r_url, r_kind, str(res.get("notes") or "").strip(), ts),
                    )
                    existing_res.add((r_title.lower(), r_url))
                    counts["resources_added"] += 1

                for rt in t.get("related_topics") or []:
                    if not isinstance(rt, dict) or not str(rt.get("name") or "").strip():
                        continue
                    pending_relations.append(
                        (
                            tid,
                            str(rt.get("subject_name") or s_name),
                            str(rt["name"]),
                            str(rt.get("relation_note") or "").strip(),
                        )
                    )

            for src_tid, rel_subj_name, rel_topic_name, rel_note in pending_relations:
                rel_sid = subj_map.get(rel_subj_name.strip().lower())
                if rel_sid is None:
                    continue
                dst_tid = topic_map.get((rel_sid, rel_topic_name.strip().lower()))
                if dst_tid is None or dst_tid == src_tid:
                    continue
                a_id, b_id = (src_tid, dst_tid) if src_tid < dst_tid else (dst_tid, src_tid)
                cur = conn.execute(
                    """
                    INSERT OR IGNORE INTO topic_relations (topic_id, related_topic_id, relation_note, created_at)
                    VALUES (?, ?, ?, ?)
                    """,
                    (a_id, b_id, rel_note, ts),
                )
                if cur.rowcount > 0:
                    counts["relations_added"] += 1

            for lg in raw_logs:
                l_title = str(lg.get("title") or "").strip()
                l_date_raw = str(lg.get("learned_date") or "").strip()
                if not l_title or not l_date_raw:
                    continue
                l_date = validate_date(l_date_raw)
                s_name = str(lg.get("subject_name") or "General").strip() or "General"
                t_name = str(lg.get("topic_name") or "").strip()
                if not t_name:
                    continue
                sid = ensure_subject(s_name, color=str(lg.get("subject_color") or ""))
                tid, _ = ensure_topic(sid, t_name)
                dup = conn.execute(
                    """
                    SELECT id FROM daily_logs
                    WHERE learned_date = ? AND topic_id = ? AND title = ? COLLATE NOCASE
                    """,
                    (l_date, tid, l_title),
                ).fetchone()
                if dup is not None:
                    counts["skipped_existing"] += 1
                    continue
                dur = self._parse_duration(lg.get("duration_minutes"))  # type: ignore[attr-defined]
                conn.execute(
                    """
                    INSERT INTO daily_logs (
                        learned_date, topic_id, title, notes, concepts_summary,
                        duration_minutes, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        l_date,
                        tid,
                        l_title,
                        str(lg.get("notes") or "").strip(),
                        str(lg.get("concepts_summary") or "").strip(),
                        dur,
                        ts,
                        ts,
                    ),
                )
                counts["logs_added"] += 1

        return counts

    def import_markdown_folder(
        self,
        *,
        subfolder: str = "",
        default_subject: str = "Imported Notes",
    ) -> dict[str, Any]:
        """Scan notes/ (or a safe subfolder within it) and ingest untracked .md files."""
        notes_root = self.notes_dir.resolve()  # type: ignore[attr-defined]
        clean_sub = (subfolder or "").strip().replace("\\", "/").strip("/")
        if clean_sub:
            for seg in clean_sub.split("/"):
                if seg in (".", "..") or ":" in seg:
                    raise ValidationError("Invalid subfolder path.")
            scan_root = (notes_root / clean_sub).resolve()
            try:
                scan_root.relative_to(notes_root)
            except ValueError as exc:
                raise ValidationError("Subfolder must remain inside notes directory.") from exc
        else:
            scan_root = notes_root

        synced_existing = self.sync_notes_from_disk()  # type: ignore[attr-defined]
        if not scan_root.exists():
            return {
                "files_scanned": 0,
                "subjects_created": 0,
                "topics_imported": 0,
                "concepts_imported": 0,
                "synced_existing": synced_existing,
                "skipped_existing": 0,
            }

        files_scanned = 0
        subjects_created = 0
        topics_imported = 0
        concepts_imported = 0
        skipped_existing = 0
        ts = audit_now_iso()

        md_files = sorted(
            p
            for p in scan_root.rglob("*")
            if p.is_file() and p.suffix.lower() in (".md", ".markdown")
        )

        with self._connect() as conn:  # type: ignore[attr-defined]
            registered_files = {
                str(r["note_file"]).lower()
                for r in conn.execute(
                    "SELECT note_file FROM topics WHERE note_file != '' "
                    "UNION ALL SELECT note_file FROM concepts WHERE note_file != ''"
                ).fetchall()
            }
            subj_map: dict[str, int] = {
                str(r["name"]).lower(): int(r["id"])
                for r in conn.execute("SELECT id, name FROM subjects").fetchall()
            }
            topic_map: dict[tuple[int, str], int] = {
                (int(r["subject_id"]), str(r["name"]).lower()): int(r["id"])
                for r in conn.execute("SELECT id, subject_id, name FROM topics").fetchall()
            }

            def upsert_subj(name: str) -> int:
                nonlocal subjects_created
                clean = self._require_non_empty(name, "Subject name")  # type: ignore[attr-defined]
                key = clean.lower()
                if key in subj_map:
                    return subj_map[key]
                sid, _ = self._get_or_create_subject_in_conn(conn, clean, ts=ts)  # type: ignore[attr-defined]
                subj_map[key] = sid
                subjects_created += 1
                return sid

            for path in md_files:
                rel_posix = path.resolve().relative_to(notes_root).as_posix()
                if rel_posix.lower().startswith("assets/"):
                    continue
                files_scanned += 1
                if rel_posix.lower() in registered_files:
                    skipped_existing += 1
                    continue

                content = path.read_text(encoding="utf-8", errors="replace")
                st = path.stat()
                parts = rel_posix.split("/")
                h1_or_stem = self._extract_h1_title(content, path.stem)

                if len(parts) >= 3:
                    sid = upsert_subj(parts[0])
                    t_name = parts[1].strip() or parts[0]
                    t_key = (sid, t_name.lower())
                    if t_key not in topic_map:
                        cur_t = conn.execute(
                            """
                            INSERT INTO topics (subject_id, name, created_at, updated_at)
                            VALUES (?, ?, ?, ?)
                            """,
                            (sid, t_name, ts, ts),
                        )
                        topic_map[t_key] = int(cur_t.lastrowid)
                        topics_imported += 1
                    tid = topic_map[t_key]

                    dup_c = conn.execute(
                        "SELECT id FROM concepts WHERE topic_id = ? AND title = ? COLLATE NOCASE",
                        (tid, h1_or_stem),
                    ).fetchone()
                    if dup_c is not None:
                        skipped_existing += 1
                        continue
                    conn.execute(
                        """
                        INSERT INTO concepts (
                            topic_id, daily_log_id, title, study_markdown, note_file,
                            note_mtime_ns, note_size, mastery, created_at, updated_at
                        )
                        VALUES (?, NULL, ?, ?, ?, ?, ?, 'learning', ?, ?)
                        """,
                        (tid, h1_or_stem, content, rel_posix, st.st_mtime_ns, st.st_size, ts, ts),
                    )
                    concepts_imported += 1
                else:
                    subj_name = parts[0] if len(parts) == 2 else default_subject
                    sid = upsert_subj(subj_name)
                    t_key = (sid, h1_or_stem.lower())
                    if t_key in topic_map:
                        skipped_existing += 1
                        continue
                    cur_t = conn.execute(
                        """
                        INSERT INTO topics (
                            subject_id, name, notes, note_file,
                            note_mtime_ns, note_size, created_at, updated_at
                        )
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (sid, h1_or_stem, content, rel_posix, st.st_mtime_ns, st.st_size, ts, ts),
                    )
                    topic_map[t_key] = int(cur_t.lastrowid)
                    topics_imported += 1

                registered_files.add(rel_posix.lower())

        return {
            "files_scanned": files_scanned,
            "subjects_created": subjects_created,
            "topics_imported": topics_imported,
            "concepts_imported": concepts_imported,
            "synced_existing": synced_existing,
            "skipped_existing": skipped_existing,
        }
