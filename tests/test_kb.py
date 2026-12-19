"""Comprehensive unit and API integration tests for My Knowledge Base."""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import struct
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import kb as kb_cli  # noqa: E402
import kb_core  # noqa: E402
from kb_core import (  # noqa: E402
    ExternalTimeError,
    KnowledgeBase,
    NotFoundError,
    ValidationError,
    _parse_ntp_packet,
    reset_external_time_cache,
)
from server import create_server  # noqa: E402

FIXED_EXTERNAL_UTC = dt.datetime(2026, 12, 19, 14, 0, 0, tzinfo=dt.timezone.utc).timestamp()


class KnowledgeBaseCoreTests(unittest.TestCase):
    def setUp(self) -> None:
        reset_external_time_cache()
        self.env_patcher = mock.patch.dict(os.environ, {"KB_TZ_OFFSET": "+05:30"})
        self.env_patcher.start()
        self.time_patcher = mock.patch(
            "kb_core._fetch_external_utc_epoch",
            return_value=(FIXED_EXTERNAL_UTC, "ntp:mock"),
        )
        self.time_patcher.start()
        self.tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp.name) / "test_kb.db"
        self.kb = KnowledgeBase(self.db_path)

    def tearDown(self) -> None:
        self.tmp.cleanup()
        self.time_patcher.stop()
        self.env_patcher.stop()
        reset_external_time_cache()

    def test_subject_topic_concept_resource_and_relations(self) -> None:
        cs = self.kb.create_subject("Computer Science", "CS fundamentals", "#4f46e5")
        math = self.kb.create_subject("Mathematics", "Math", "#0ea5e9")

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

        # Symmetric link visible from the other topic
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

        # Standalone concept added on another day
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

        # Deleting a daily log preserves the concept created in the topic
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

        # Escaping % should only match literal '%'
        pct_results = self.kb.search_topics("100%")
        self.assertEqual([r["name"] for r in pct_results], ["100% Test Coverage"])

        # Content search matches concept text when include_content=True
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

    def test_live_markdown_study_files_and_disk_sync(self) -> None:
        hld = self.kb.create_subject("HLD", "High-Level System Design")
        comm = self.kb.create_topic(hld["id"], "Cluster Communication")
        gossip = self.kb.add_concept(
            comm["id"],
            "Gossip Protocol",
            explanation="Epidemic peer-to-peer state dissemination.",
        )

        # Save concept markdown -> creates real .md file inside notes_dir
        saved = self.kb.save_concept_markdown(
            gossip["id"],
            "# Gossip Protocol\n\n## Fanout\nEach node picks `k` random peers every round.\n",
        )
        self.assertEqual(saved["note_file"], "HLD/Cluster Communication/Gossip Protocol.md")
        self.assertTrue(saved["exists_on_disk"])
        disk_path = Path(saved["abs_path"])
        self.assertTrue(disk_path.is_file())

        # Simulate external edit on disk (e.g. VS Code / Obsidian)
        disk_path.write_text(
            "# Gossip Protocol\n\n## Epidemic Spread\nConverges in O(log N) rounds.\n",
            encoding="utf-8",
        )
        refreshed = self.kb.get_concept_markdown(gossip["id"])
        self.assertIn("O(log N) rounds", refreshed["content"])

        # Search should now find content synced from disk
        matches = self.kb.search_topics("Epidemic Spread", include_content=True)
        self.assertEqual([t["name"] for t in matches], ["Cluster Communication"])

        # Topic-level markdown file works symmetrically
        t_doc = self.kb.save_topic_markdown(comm["id"], "# Cluster Communication\n\nOverview notes.")
        self.assertEqual(t_doc["note_file"], "HLD/Cluster Communication.md")
        self.assertTrue(Path(t_doc["abs_path"]).is_file())

        # Path traversal must be rejected
        with self.assertRaises(ValidationError):
            self.kb.save_concept_markdown(gossip["id"], "bad", filename="../escape.md")

    def test_external_time_ignores_system_clock_and_blocks_future_dates(self) -> None:
        # Verify 48-byte NTP packet parsing
        ntp_seconds = int(FIXED_EXTERNAL_UTC) + kb_core.NTP_EPOCH_DELTA
        fake_packet = struct.pack("!12I", 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ntp_seconds, 0)
        self.assertEqual(int(_parse_ntp_packet(fake_packet)), int(FIXED_EXTERNAL_UTC))

        # Even if laptop date/time were forged to 2030, external today stays 2026-12-19
        fake_dt_cls = mock.MagicMock(wraps=dt.datetime)
        fake_dt_cls.now.return_value = dt.datetime(2030, 5, 1, 10, 0, 0, tzinfo=dt.timezone.utc)
        with mock.patch("kb_core.dt.datetime", fake_dt_cls):
            self.assertEqual(kb_core.today_str(), "2026-12-19")

        # Future date insertion must be rejected
        with self.assertRaises(ValidationError):
            self.kb.create_daily_log(
                learned_date="2026-12-20",
                subject_name="HLD",
                topic_name="Caching",
                title="Future entry attempt",
            )

        # Updating an existing entry to a future date must also be rejected
        valid_log = self.kb.create_daily_log(
            learned_date="2026-12-19",
            subject_name="HLD",
            topic_name="Caching",
            title="LRU eviction",
        )
        with self.assertRaises(ValidationError):
            self.kb.update_daily_log(valid_log["id"], learned_date="2026-12-25")

        # When external time fails and cache is empty, fail closed (no laptop clock fallback)
        reset_external_time_cache()
        with mock.patch("kb_core._fetch_external_utc_epoch", side_effect=ExternalTimeError("offline")):
            with self.assertRaises(ExternalTimeError):
                kb_core.today_str()


class KnowledgeBaseAPITests(unittest.TestCase):
    def setUp(self) -> None:
        reset_external_time_cache()
        self.env_patcher = mock.patch.dict(os.environ, {"KB_TZ_OFFSET": "+05:30"})
        self.env_patcher.start()
        self.time_patcher = mock.patch(
            "kb_core._fetch_external_utc_epoch",
            return_value=(FIXED_EXTERNAL_UTC, "ntp:mock"),
        )
        self.time_patcher.start()
        self.tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp.name) / "api_kb.db"
        self.export_dir = Path(self.tmp.name) / "exports"
        self.server = create_server(
            host="127.0.0.1",
            port=0,
            db_path=self.db_path,
            export_dir=self.export_dir,
        )
        self.port = self.server.server_address[1]
        self.base_url = f"http://127.0.0.1:{self.port}"
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        self.tmp.cleanup()
        self.time_patcher.stop()
        self.env_patcher.stop()
        reset_external_time_cache()

    def _request(self, method: str, path: str, body: dict | None = None) -> tuple[int, dict | str]:
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {"Content-Type": "application/json"} if body is not None else {}
        req = urllib.request.Request(f"{self.base_url}{path}", data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                raw = resp.read().decode("utf-8")
                ctype = resp.headers.get("Content-Type", "")
                if "application/json" in ctype:
                    return resp.status, json.loads(raw)
                return resp.status, raw
        except urllib.error.HTTPError as err:
            raw = err.read().decode("utf-8")
            return err.code, json.loads(raw)

    def test_end_to_end_http_workflow_and_static_assets(self) -> None:
        status, html = self._request("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn("My Knowledge Base", html)

        asset_match = re.search(r'(?:href|src)="([^"]+\.(?:css|js))"', html)
        self.assertIsNotNone(asset_match, "Expected CSS/JS asset reference in index.html")
        asset_path = asset_match.group(1)
        if not asset_path.startswith("/"):
            asset_path = f"/{asset_path}"
        status, _ = self._request("GET", asset_path)
        self.assertEqual(status, 200)

        # Duplicate server bind on same port must fail instead of hijacking port
        if sys.platform.startswith("win"):
            with self.assertRaises(OSError):
                create_server(host="127.0.0.1", port=self.port, db_path=self.db_path)

        # Path traversal must be rejected
        status, _ = self._request("GET", "/../kb_core.py")
        self.assertIn(status, (403, 404))

        # External time endpoint & future date rejection
        status, time_res = self._request("GET", "/api/time")
        self.assertEqual(status, 200)
        self.assertEqual(time_res["today"], "2026-12-19")
        self.assertEqual(time_res["source"], "ntp:mock")

        status, future_err = self._request(
            "POST",
            "/api/daily",
            {
                "learned_date": "2026-12-20",
                "subject_name": "Physics",
                "topic_name": "Quantum Mechanics",
                "title": "Future date attempt",
            },
        )
        self.assertEqual(status, 400)
        self.assertIn("future date", future_err["error"].lower())

        # Create daily log (auto-creates subject & topic)
        status, created = self._request(
            "POST",
            "/api/daily",
            {
                "learned_date": "2026-12-19",
                "subject_name": "Physics",
                "topic_name": "Quantum Mechanics",
                "title": "Studied wave-particle duality",
                "notes": "De Broglie wavelength formula.",
                "duration_minutes": 40,
                "new_concepts": [
                    {"title": "De Broglie Wavelength", "explanation": "lambda = h / p", "mastery": "familiar"}
                ],
            },
        )
        self.assertEqual(status, 201)
        log_id = created["id"]
        topic_id = created["topic_id"]

        # Search topic by name
        status, search_res = self._request("GET", "/api/topics/search?q=Quantum")
        self.assertEqual(status, 200)
        self.assertEqual(len(search_res["topics"]), 1)
        self.assertEqual(search_res["topics"][0]["id"], topic_id)

        # View specific day
        status, day_res = self._request("GET", "/api/daily?date=2026-12-19")
        self.assertEqual(status, 200)
        self.assertEqual(day_res["summary"]["entry_count"], 1)
        self.assertEqual(day_res["logs"][0]["id"], log_id)

        # Fetch single log and clear duration via PATCH
        status, single_log = self._request("GET", f"/api/daily/{log_id}")
        self.assertEqual(status, 200)
        self.assertEqual(single_log["duration_minutes"], 40)

        status, updated_log = self._request(
            "PATCH",
            f"/api/daily/{log_id}",
            {"title": "Studied wave-particle duality & double slit", "duration_minutes": None},
        )
        self.assertEqual(status, 200)
        self.assertIsNone(updated_log["duration_minutes"])

        status, patch_future_err = self._request(
            "PATCH",
            f"/api/daily/{log_id}",
            {"learned_date": "2026-12-25"},
        )
        self.assertEqual(status, 400)
        self.assertIn("future date", patch_future_err["error"].lower())

        # Bad date returns 400
        status, err = self._request("GET", "/api/daily?date=invalid")
        self.assertEqual(status, 400)
        self.assertIn("error", err)

        # Subject, Topic, Concept, Resource, Relation, Dashboard, Search, and Export APIs
        status, subj = self._request("POST", "/api/subjects", {"name": "Math", "description": "Pure math"})
        self.assertEqual(status, 201)
        status, topic2 = self._request(
            "POST",
            "/api/topics",
            {"subject_id": subj["id"], "name": "Linear Algebra", "summary": "Matrices and eigenvalues"},
        )
        self.assertEqual(status, 201)
        status, concept = self._request(
            "POST",
            f"/api/topics/{topic2['id']}/concepts",
            {"title": "Eigenvalue", "explanation": "Av = lambda v", "mastery": "learning"},
        )
        self.assertEqual(status, 201)
        status, _ = self._request("PATCH", f"/api/concepts/{concept['id']}", {"mastery": "mastered"})
        self.assertEqual(status, 200)
        status, res = self._request(
            "POST",
            f"/api/topics/{topic2['id']}/resources",
            {"title": "3Blue1Brown", "url": "https://www.3blue1brown.com", "kind": "video"},
        )
        self.assertEqual(status, 201)
        status, rel_topic = self._request(
            "POST",
            f"/api/topics/{topic2['id']}/relations",
            {"related_topic_id": topic_id, "relation_note": "Used in quantum states"},
        )
        self.assertEqual(status, 200)
        self.assertEqual(len(rel_topic["related_topics"]), 1)

        status, dash = self._request("GET", "/api/dashboard")
        self.assertEqual(status, 200)
        self.assertEqual(dash["stats"]["topics"], 2)

        status, days = self._request("GET", "/api/daily/days?month=2026-12")
        self.assertEqual(status, 200)
        self.assertEqual(len(days["days"]), 1)

        status, unified = self._request("GET", "/api/search?q=Eigen")
        self.assertEqual(status, 200)
        self.assertEqual(len(unified["concepts"]), 1)

        status, md_export = self._request("POST", "/api/export/markdown", {})
        self.assertEqual(status, 200)
        self.assertEqual(md_export["topic_files"], 2)
        self.assertTrue((self.export_dir / "subjects").is_dir())

        status, json_export = self._request("GET", "/api/export/json")
        self.assertEqual(status, 200)
        self.assertEqual(len(json_export["topics"]), 2)

        # Concept & Topic Markdown study APIs (GET, PUT, download, validation)
        status, md_doc = self._request(
            "PUT",
            f"/api/concepts/{concept['id']}/markdown",
            {"content": "# Eigenvalue\n\n## Definition\n`A v = lambda v`.\n"},
        )
        self.assertEqual(status, 200)
        self.assertTrue(md_doc["exists_on_disk"])
        self.assertIn("Eigenvalue.md", md_doc["note_file"])

        status, md_fetched = self._request("GET", f"/api/concepts/{concept['id']}/markdown")
        self.assertEqual(status, 200)
        self.assertIn("Definition", md_fetched["content"])

        status, md_raw = self._request("GET", f"/api/concepts/{concept['id']}/markdown/download")
        self.assertEqual(status, 200)
        self.assertIn("# Eigenvalue", md_raw)

        status, topic_md = self._request(
            "PUT",
            f"/api/topics/{topic2['id']}/markdown",
            {"content": "# Linear Algebra\n\nCore study guide."},
        )
        self.assertEqual(status, 200)
        self.assertTrue(topic_md["exists_on_disk"])

        # Traversal rejected with 400
        status, bad_md = self._request(
            "PUT",
            f"/api/concepts/{concept['id']}/markdown",
            {"content": "x", "filename": "../../secret.md"},
        )
        self.assertEqual(status, 400)
        self.assertIn("error", bad_md)

        # Cleanup mutations
        status, _ = self._request("DELETE", f"/api/topics/{topic2['id']}/relations/{topic_id}")
        self.assertEqual(status, 200)
        status, _ = self._request("DELETE", f"/api/resources/{res['id']}")
        self.assertEqual(status, 200)
        status, _ = self._request("DELETE", f"/api/concepts/{concept['id']}")
        self.assertEqual(status, 200)
        status, _ = self._request("DELETE", f"/api/daily/{log_id}")
        self.assertEqual(status, 200)

    def test_cli_commands(self) -> None:
        code = kb_cli.main(
            [
                "--db",
                str(self.db_path),
                "log",
                "--date",
                "2026-12-19",
                "--subject",
                "History",
                "--topic",
                "Industrial Revolution",
                "--title",
                "Reviewed steam engine timeline",
                "--notes",
                "James Watt improvements",
                "--minutes",
                "25",
            ]
        )
        self.assertEqual(code, 0)
        self.assertEqual(kb_cli.main(["--db", str(self.db_path), "search", "Industrial"]), 0)
        self.assertEqual(kb_cli.main(["--db", str(self.db_path), "day", "2026-12-19"]), 0)
        self.assertEqual(kb_cli.main(["--db", str(self.db_path), "show", "Industrial Revolution"]), 0)

        # CLI add-concept + attach-md + study
        md_src = Path(self.tmp.name) / "steam_engine.md"
        md_src.write_text("# Steam Engine\n\nSeparate condenser improved efficiency.\n", encoding="utf-8")
        self.assertEqual(
            kb_cli.main(
                [
                    "--db",
                    str(self.db_path),
                    "add-concept",
                    "--topic",
                    "Industrial Revolution",
                    "--title",
                    "Watt Steam Engine",
                    "--md-file",
                    str(md_src),
                ]
            ),
            0,
        )
        self.assertEqual(kb_cli.main(["--db", str(self.db_path), "study", "Watt Steam Engine"]), 0)


if __name__ == "__main__":
    unittest.main()
