"""JSON/Markdown export utilities and empty-database starter seeding."""

from __future__ import annotations

import datetime as dt
from pathlib import Path
from typing import Any

from .exceptions import ValidationError
from .external_time import audit_now_iso, today_str
from .utils import slugify_filename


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
