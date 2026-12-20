"""Unit tests for core subjects, topics, concepts, daily logs, search, and exports."""

from __future__ import annotations

from pathlib import Path
from unittest import mock

from backend import NotFoundError, ValidationError
from helpers import BaseKBTestCase


class StorageCoreTests(BaseKBTestCase):
    def test_subject_topic_concept_resource_and_relations(self) -> None:
        cs = self.kb.create_subject("Computer Science", "CS fundamentals", "#2f6b5d")
        math = self.kb.create_subject("Mathematics", "Math", "#5a8f82")

        graphs = self.kb.create_topic(
            cs["id"],
            "Graph Theory",
            summary="Graphs and shortest paths",
            notes="## Overview\nUse adjacency lists.",
            tags="graphs, algorithms, Graphs",
        )
        self.assertEqual(graphs["tags"], "graphs, algorithms")

        lin_alg = self.kb.create_topic(math["id"], "Linear Algebra")

        c1 = self.kb.add_concept(
            graphs["id"],
            "BFS",
            explanation="Level-order traversal",
            example="queue.popleft()",
            mastery="familiar",
        )
        self.assertEqual(c1["mastery"], "familiar")
        self.kb.update_concept(c1["id"], mastery="mastered")

        res = self.kb.add_resource(
            graphs["id"],
            "CP-Algorithms",
            url="https://cp-algorithms.com",
            kind="article",
            notes="Great reference",
        )
        self.assertEqual(res["kind"], "article")

        self.kb.link_related_topics(graphs["id"], lin_alg["id"], "Adjacency matrix eigenvectors")

        full_topic = self.kb.get_topic(graphs["id"])
        self.assertEqual(len(full_topic["concepts"]), 1)
        self.assertEqual(full_topic["concepts"][0]["mastery"], "mastered")
        self.assertEqual(len(full_topic["resources"]), 1)
        self.assertEqual(len(full_topic["related_topics"]), 1)
        self.assertEqual(full_topic["related_topics"][0]["name"], "Linear Algebra")

        other_topic = self.kb.get_topic(lin_alg["id"])
        self.assertEqual(other_topic["related_topics"][0]["name"], "Graph Theory")

        self.kb.unlink_related_topics(graphs["id"], lin_alg["id"])
        self.assertEqual(len(self.kb.get_topic(graphs["id"])["related_topics"]), 0)

    def test_daily_learning_log_and_day_overview(self) -> None:
        log = self.kb.create_daily_log(
            learned_date="2026-12-18",
            subject_name="Databases",
            topic_name="B-Tree Indexing",
            title="Learned how B+Tree leaf pages split",
            notes="Leaf pages link sequentially for range scans.",
            duration_minutes=45,
            new_concepts=[
                {
                    "title": "Covering Index",
                    "explanation": "Includes all queried columns in the index.",
                    "mastery": "learning",
                }
            ],
        )
        self.assertEqual(log["subject_name"], "Databases")
        self.assertEqual(log["topic_name"], "B-Tree Indexing")
        self.assertEqual(len(log["linked_concepts"]), 1)

        topic_id = log["topic_id"]
        self.kb.create_daily_log(
            learned_date="2026-12-19",
            topic_id=topic_id,
            title="Practiced EXPLAIN ANALYZE",
            duration_minutes=30,
        )

        day_18 = self.kb.get_day_overview("2026-12-18")
        self.assertEqual(day_18["summary"]["entry_count"], 1)
        self.assertEqual(day_18["summary"]["concept_count"], 1)
        self.assertEqual(day_18["summary"]["total_minutes"], 45)
        self.assertEqual(day_18["logs"][0]["title"], "Learned how B+Tree leaf pages split")

        day_19 = self.kb.get_day_overview("2026-12-19")
        self.assertEqual(day_19["summary"]["entry_count"], 1)
        self.assertEqual(day_19["summary"]["total_minutes"], 30)

        empty_day = self.kb.get_day_overview("2026-12-01")
        self.assertEqual(empty_day["summary"]["entry_count"], 0)

        self.kb.delete_daily_log(log["id"])
        topic = self.kb.get_topic(topic_id)
        self.assertEqual(len(topic["concepts"]), 1)
        self.assertIsNone(topic["concepts"][0]["daily_log_id"])

    def test_search_topics_ranking_and_like_escaping(self) -> None:
        subj = self.kb.create_subject("Programming")
        self.kb.create_topic(subj["id"], "SQL")
        self.kb.create_topic(subj["id"], "SQLite Internals")
        self.kb.create_topic(subj["id"], "NoSQL Databases")
        t_pct = self.kb.create_topic(subj["id"], "100% Test Coverage")
        self.kb.add_concept(t_pct["id"], "Branch Coverage", explanation="Measures every if/else branch.")

        results = self.kb.search_topics("sql")
        names = [r["name"] for r in results]
        self.assertEqual(names, ["SQL", "SQLite Internals", "NoSQL Databases"])

        pct_results = self.kb.search_topics("100%")
        self.assertEqual([r["name"] for r in pct_results], ["100% Test Coverage"])

        by_name_only = self.kb.search_topics("Branch Coverage", include_content=False)
        self.assertEqual(by_name_only, [])
        by_content = self.kb.search_topics("Branch Coverage", include_content=True)
        self.assertEqual([r["name"] for r in by_content], ["100% Test Coverage"])

    def test_validation_errors_and_exports(self) -> None:
        with self.assertRaises(ValidationError):
            self.kb.create_subject("   ")
        with self.assertRaises(ValidationError):
            self.kb.get_day_overview("not-a-date")
        with self.assertRaises(NotFoundError):
            self.kb.get_topic(9999)

        seed_res = self.kb.seed_sample_data()
        self.assertTrue(seed_res["seeded"])

        out_dir = Path(self.tmp.name) / "exports"
        md_res = self.kb.export_markdown(out_dir)
        self.assertGreaterEqual(md_res["topic_files"], 4)
        self.assertGreaterEqual(md_res["daily_files"], 3)
        self.assertTrue((out_dir / "subjects").is_dir())
        self.assertTrue((out_dir / "daily").is_dir())

        json_dump = self.kb.export_json()
        self.assertEqual(len(json_dump["subjects"]), 3)

    def test_standalone_concepts_appear_in_calendar_heatmap_dashboard_and_export(self) -> None:
        hld = self.kb.create_subject("HLD")
        comm = self.kb.create_topic(hld["id"], "Cluster Communication")
        storage = self.kb.create_topic(hld["id"], "Distributed Storage")

        # Standalone concept added on mocked today (2026-12-19) with no daily log yet
        c_standalone = self.kb.add_concept(
            comm["id"],
            "Gossip Protocol",
            explanation="Epidemic peer-to-peer state dissemination.",
        )
        self.assertEqual(c_standalone["learned_date"], "2026-12-19")

        days = self.kb.list_learning_days(month="2026-12")
        self.assertEqual(len(days), 1)
        self.assertEqual(days[0]["date"], "2026-12-19")
        self.assertEqual(days[0]["entry_count"], 1)
        self.assertEqual(days[0]["log_count"], 0)
        self.assertEqual(days[0]["standalone_concept_count"], 1)
        self.assertIn("Cluster Communication", days[0]["topic_names"])

        dash = self.kb.get_dashboard()
        self.assertEqual(dash["stats"]["learning_days"], 1)
        self.assertEqual(len(dash["today_overview"]["standalone_concepts"]), 1)

        out_dir = Path(self.tmp.name) / "exports_standalone"
        md_res = self.kb.export_markdown(out_dir)
        self.assertEqual(md_res["daily_files"], 1)
        daily_md = (out_dir / "daily" / "2026-12-19.md").read_text(encoding="utf-8")
        self.assertIn("Gossip Protocol", daily_md)

        # Daily logs with linked concepts must not double-count linked concepts as standalone
        self.kb.create_daily_log(
            learned_date="2026-12-18",
            topic_id=storage["id"],
            title="Studied quorum replication",
            duration_minutes=35,
            new_concepts=[{"title": "Sloppy Quorum", "explanation": "Fallback write availability"}],
        )
        self.kb.create_daily_log(
            learned_date="2026-12-19",
            topic_id=storage["id"],
            title="Reviewed consistent hashing",
            new_concepts=[{"title": "Virtual Nodes", "explanation": "Rebalance shards smoothly"}],
        )

        days_after = {d["date"]: d for d in self.kb.list_learning_days(month="2026-12")}
        self.assertEqual(set(days_after.keys()), {"2026-12-19", "2026-12-18"})
        self.assertEqual(days_after["2026-12-18"]["entry_count"], 1)
        self.assertEqual(days_after["2026-12-18"]["log_count"], 1)
        self.assertEqual(days_after["2026-12-18"]["standalone_concept_count"], 0)
        self.assertEqual(days_after["2026-12-19"]["entry_count"], 2)
        self.assertEqual(days_after["2026-12-19"]["log_count"], 1)
        self.assertEqual(days_after["2026-12-19"]["standalone_concept_count"], 1)
        self.assertEqual(self.kb.get_dashboard()["stats"]["learning_days"], 2)

    def test_atomic_daily_log_and_concept_creation_rollback(self) -> None:
        # 1) Invalid mastery on 2nd concept rolls back new subject, topic, daily log, and 1st concept
        with self.assertRaises(ValidationError):
            self.kb.create_daily_log(
                learned_date="2026-12-19",
                subject_name="AtomicSubj",
                topic_name="AtomicTopic",
                title="Atomic log batch",
                new_concepts=[
                    {"title": "Valid First", "create_note_file": True},
                    {"title": "Broken Second", "mastery": "not_valid"},
                ],
            )
        self.assertEqual(self.kb.list_subjects(), [])
        self.assertEqual(self.kb.list_topics(), [])
        self.assertEqual(self.kb.get_day_overview("2026-12-19")["logs"], [])
        self.assertFalse((self.kb.notes_dir / "AtomicSubj").exists())

        # 2) Disk write failure on 2nd concept rolls back DB rows AND unlinks 1st concept's .md file
        real_write = self.kb._write_note_file
        call_count = 0

        def fail_on_second_file(rel_path: str, content: str):
            nonlocal call_count
            call_count += 1
            if call_count == 2:
                raise OSError("Simulated disk failure")
            return real_write(rel_path, content)

        with mock.patch.object(self.kb, "_write_note_file", side_effect=fail_on_second_file):
            with self.assertRaises(OSError):
                self.kb.create_daily_log(
                    learned_date="2026-12-19",
                    subject_name="AtomicDisk",
                    topic_name="BatchNotes",
                    title="Batch write failure test",
                    new_concepts=[
                        {"title": "First Written Note", "create_note_file": True},
                        {"title": "Second Failing Note", "create_note_file": True},
                    ],
                )

        self.assertEqual(self.kb.list_subjects(), [])
        self.assertEqual(self.kb.list_topics(), [])
        self.assertEqual(self.kb.get_day_overview("2026-12-19")["logs"], [])
        self.assertFalse((self.kb.notes_dir / "AtomicDisk").exists())

    def test_dashboard_streak_weekly_minutes_and_needs_review_filters(self) -> None:
        math = self.kb.create_subject("Math")
        calc = self.kb.create_topic(math["id"], "Calculus")
        la = self.kb.create_topic(math["id"], "Linear Algebra")
        self.kb.add_concept(calc["id"], "Chain Rule", mastery="learning")
        self.kb.add_concept(la["id"], "Eigenvalue", mastery="mastered")

        # 3-day consecutive streak ending 2026-12-19 + older entry outside 7-day window
        self.kb.create_daily_log(learned_date="2026-12-01", topic_id=calc["id"], title="Old session", duration_minutes=90)
        self.kb.create_daily_log(learned_date="2026-12-17", topic_id=calc["id"], title="Derivatives", duration_minutes=25)
        self.kb.create_daily_log(learned_date="2026-12-18", topic_id=la["id"], title="Matrices", duration_minutes=40)
        self.kb.create_daily_log(learned_date="2026-12-19", topic_id=calc["id"], title="Integrals", duration_minutes=35)

        dash = self.kb.get_dashboard()
        self.assertEqual(dash["stats"]["streak_days"], 3)
        self.assertEqual(dash["stats"]["weekly_minutes"], 100)
        self.assertEqual(dash["stats"]["total_minutes"], 190)
        self.assertEqual(dash["stats"]["needs_review_concepts"], 1)
        self.assertEqual([c["title"] for c in dash["review_concepts"]], ["Chain Rule"])

        review_topics = self.kb.list_topics(needs_review=True)
        self.assertEqual([t["name"] for t in review_topics], ["Calculus"])
        review_all = self.kb.search_all("", mastery="learning")
        self.assertEqual([c["title"] for c in review_all["concepts"]], ["Chain Rule"])
        self.assertEqual([t["name"] for t in review_all["topics"]], ["Calculus"])

    def test_json_restore_idempotent_and_bulk_markdown_folder_ingestion(self) -> None:
        subj = self.kb.create_subject("Networks", "Networking fundamentals")
        topic = self.kb.create_topic(subj["id"], "TCP", tags="transport")
        http_topic = self.kb.create_topic(subj["id"], "HTTP")
        self.kb.add_concept(topic["id"], "Three-Way Handshake", mastery="familiar")
        self.kb.add_resource(topic["id"], "RFC 9293", url="https://datatracker.ietf.org/doc/html/rfc9293", kind="docs")
        self.kb.link_related_topics(topic["id"], http_topic["id"], "HTTP runs over TCP")
        self.kb.create_daily_log(
            learned_date="2026-12-18",
            topic_id=topic["id"],
            title="Studied congestion window",
            duration_minutes=40,
        )
        backup = self.kb.export_json()

        # Re-importing into a fresh KnowledgeBase restores everything idempotently
        kb2_dir = Path(self.tmp.name) / "restored_kb"
        kb2_dir.mkdir()
        kb2 = self.kb.__class__(kb2_dir / "kb.db", notes_dir=kb2_dir / "notes")
        res1 = kb2.import_json(backup)
        self.assertEqual(res1["subjects_added"], 1)
        self.assertEqual(res1["topics_added"], 2)
        self.assertEqual(res1["concepts_added"], 1)
        self.assertEqual(res1["resources_added"], 1)
        self.assertEqual(res1["relations_added"], 1)
        self.assertEqual(res1["logs_added"], 1)

        res2 = kb2.import_json(backup)
        self.assertEqual(res2["subjects_added"], 0)
        self.assertEqual(res2["topics_added"], 0)
        self.assertEqual(res2["resources_added"], 0)
        self.assertEqual(res2["relations_added"], 0)
        self.assertEqual(res2["logs_added"], 0)

        # Drop raw Markdown study notes into kb2.notes_dir and bulk ingest them
        (kb2.notes_dir / "Distributed Systems" / "Consensus").mkdir(parents=True, exist_ok=True)
        (kb2.notes_dir / "Distributed Systems" / "Consensus" / "raft.md").write_text(
            "# Raft Consensus\n\nLeader election and log replication.\n",
            encoding="utf-8",
        )
        (kb2.notes_dir / "Distributed Systems" / "overview.md").write_text(
            "# Distributed Systems Overview\n\nCAP & PACELC.\n",
            encoding="utf-8",
        )
        (kb2.notes_dir / "assets").mkdir(parents=True, exist_ok=True)
        (kb2.notes_dir / "assets" / "ignored.md").write_text("# Should Ignore", encoding="utf-8")

        scanned = kb2.import_markdown_folder()
        self.assertEqual(scanned["subjects_created"], 1)
        self.assertEqual(scanned["topics_imported"], 2)
        self.assertEqual(scanned["concepts_imported"], 1)
        hits = kb2.search_topics("Leader election", include_content=True)
        self.assertEqual([h["name"] for h in hits], ["Consensus"])
