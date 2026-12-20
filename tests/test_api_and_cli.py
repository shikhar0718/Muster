"""End-to-end HTTP API and CLI command integration tests."""

from __future__ import annotations

import base64
import json
import re
import sys
import threading
import urllib.error
import urllib.request
from pathlib import Path

import kb as kb_cli
from server import create_server
from helpers import BaseKBTestCase


class HTTPAndCLITests(BaseKBTestCase):
    def setUp(self) -> None:
        super().setUp()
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
        super().tearDown()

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
        req_root = urllib.request.Request(f"{self.base_url}/", method="GET")
        with urllib.request.urlopen(req_root, timeout=5) as resp:
            self.assertEqual(resp.status, 200)
            html = resp.read().decode("utf-8")
            self.assertIn("My Knowledge Base", html)
            self.assertEqual(resp.headers.get("Cache-Control"), "no-store")

        asset_match = re.search(r'(?:href|src)="([^"]+\.(?:css|js))"', html)
        self.assertIsNotNone(asset_match, "Expected CSS/JS asset reference in index.html")
        asset_path = asset_match.group(1)
        if not asset_path.startswith("/"):
            asset_path = f"/{asset_path}"
        req_asset = urllib.request.Request(f"{self.base_url}{asset_path}", method="GET")
        with urllib.request.urlopen(req_asset, timeout=5) as resp:
            self.assertEqual(resp.status, 200)
            self.assertEqual(resp.headers.get("Cache-Control"), "public, max-age=31536000, immutable")

        if sys.platform.startswith("win"):
            with self.assertRaises(OSError):
                create_server(host="127.0.0.1", port=self.port, db_path=self.db_path)

        status, _ = self._request("GET", "/../kb_core.py")
        self.assertIn(status, (403, 404))

        for spa_route in ("/daily/2026-12-19", "/subjects/1", "/topics/1", "/study/concept/1", "/search"):
            req_spa = urllib.request.Request(f"{self.base_url}{spa_route}", method="GET")
            with urllib.request.urlopen(req_spa, timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertEqual(resp.headers.get("Cache-Control"), "no-store")
                self.assertIn("My Knowledge Base", resp.read().decode("utf-8"))

        missing_asset_status, _ = self._request("GET", "/assets/nonexistent-bundle.js")
        self.assertEqual(missing_asset_status, 404)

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

        status, search_res = self._request("GET", "/api/topics/search?q=Quantum")
        self.assertEqual(status, 200)
        self.assertEqual(len(search_res["topics"]), 1)
        self.assertEqual(search_res["topics"][0]["id"], topic_id)

        status, day_res = self._request("GET", "/api/daily?date=2026-12-19")
        self.assertEqual(status, 200)
        self.assertEqual(day_res["summary"]["entry_count"], 1)
        self.assertEqual(day_res["logs"][0]["id"], log_id)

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

        status, err = self._request("GET", "/api/daily?date=invalid")
        self.assertEqual(status, 400)
        self.assertIn("error", err)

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
        self.assertEqual(dash["stats"]["streak_days"], 1)
        self.assertIn("weekly_minutes", dash["stats"])

        status, rev_topics = self._request("GET", "/api/topics?needs_review=true")
        self.assertEqual(status, 200)
        self.assertIn("topics", rev_topics)

        status, rev_search = self._request("GET", "/api/search?mastery=learning")
        self.assertEqual(status, 200)
        self.assertIn("concepts", rev_search)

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

        status, md_scan = self._request("POST", "/api/import/markdown", {})
        self.assertEqual(status, 200)
        self.assertIn("topics_imported", md_scan)

        status, json_imp = self._request("POST", "/api/import/json", {"data": json_export})
        self.assertEqual(status, 200)
        self.assertGreaterEqual(json_imp["skipped_existing"], 1)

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

        status, c_conflict = self._request(
            "POST",
            f"/api/topics/{topic2['id']}/concepts",
            {"title": "Eigenvector", "explanation": "Axis"},
        )
        self.assertEqual(status, 201)
        status, conflict_res = self._request(
            "PUT",
            f"/api/concepts/{c_conflict['id']}/markdown",
            {"content": "# Dup", "filename": "Eigenvalue.md"},
        )
        self.assertEqual(status, 409)
        self.assertEqual(conflict_res["code"], "FILENAME_CONFLICT")
        self.assertEqual(conflict_res["suggested_filename"], "Eigenvalue-part2.md")
        status, _ = self._request("DELETE", f"/api/concepts/{c_conflict['id']}")
        self.assertEqual(status, 200)

        png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
        status, uploaded = self._request(
            "POST",
            "/api/notes/assets",
            {
                "filename": "pca plot.png",
                "data_base64": base64.b64encode(png_bytes).decode("ascii"),
                "subfolder": "Linear Algebra",
            },
        )
        self.assertEqual(status, 201)
        req = urllib.request.Request(f"{self.base_url}{uploaded['url']}", method="GET")
        with urllib.request.urlopen(req, timeout=5) as resp:
            self.assertEqual(resp.status, 200)
            self.assertEqual(resp.headers.get("Content-Type"), "image/png")
            self.assertEqual(resp.headers.get("X-Content-Type-Options"), "nosniff")
            self.assertEqual(resp.read(), png_bytes)

        bad_asset_status, _ = self._request("GET", "/api/notes/assets/..%2Fknowledge_base.db")
        self.assertEqual(bad_asset_status, 400)

        status, bad_md = self._request(
            "PUT",
            f"/api/concepts/{concept['id']}/markdown",
            {"content": "x", "filename": "../../secret.md"},
        )
        self.assertEqual(status, 400)
        self.assertIn("error", bad_md)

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

    def test_cors_restricts_to_localhost_origins(self) -> None:
        # 1) Requests without an Origin header omit Access-Control-Allow-Origin: *
        no_origin_req = urllib.request.Request(f"{self.base_url}/api/subjects", method="GET")
        with urllib.request.urlopen(no_origin_req, timeout=5) as resp:
            self.assertEqual(resp.status, 200)
            self.assertIsNone(resp.headers.get("Access-Control-Allow-Origin"))
            self.assertEqual(resp.headers.get("Vary"), "Origin")

        # 2) Trusted localhost & 127.0.0.1 origins receive reflected ACAO header
        for trusted in ("http://localhost:5173", "http://127.0.0.1:8000", "http://[::1]:5173"):
            req = urllib.request.Request(
                f"{self.base_url}/api/subjects",
                method="GET",
                headers={"Origin": trusted},
            )
            with urllib.request.urlopen(req, timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertEqual(resp.headers.get("Access-Control-Allow-Origin"), trusted)

            pre = urllib.request.Request(
                f"{self.base_url}/api/export/json",
                method="OPTIONS",
                headers={"Origin": trusted},
            )
            with urllib.request.urlopen(pre, timeout=5) as resp:
                self.assertEqual(resp.status, 204)
                self.assertEqual(resp.headers.get("Access-Control-Allow-Origin"), trusted)

        # 3) Untrusted external, subdomain-spoofed, or null origins are rejected without ACAO
        for evil in ("https://evil.example", "http://localhost.evil.com", "null", "https://evil@localhost:5173"):
            for method in ("GET", "POST", "OPTIONS"):
                req = urllib.request.Request(
                    f"{self.base_url}/api/export/json",
                    method=method,
                    headers={"Origin": evil, "Content-Type": "application/json"},
                    data=b"{}" if method == "POST" else None,
                )
                with self.assertRaises(urllib.error.HTTPError) as ctx:
                    urllib.request.urlopen(req, timeout=5)
                self.assertEqual(ctx.exception.code, 403)
                self.assertIsNone(ctx.exception.headers.get("Access-Control-Allow-Origin"))
