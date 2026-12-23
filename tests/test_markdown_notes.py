"""Tests for live Markdown study files on disk and database synchronization."""

from __future__ import annotations

import base64
from pathlib import Path

from backend import FilenameConflictError, NotFoundError, ValidationError
from helpers import BaseKBTestCase


class MarkdownNotesTests(BaseKBTestCase):
    def test_live_markdown_study_files_and_disk_sync(self) -> None:
        hld = self.kb.create_subject("HLD", "High-Level System Design")
        comm = self.kb.create_topic(hld["id"], "Cluster Communication")
        gossip = self.kb.add_concept(
            comm["id"],
            "Gossip Protocol",
            explanation="Epidemic peer-to-peer state dissemination.",
        )

        saved = self.kb.save_concept_markdown(
            gossip["id"],
            "# Gossip Protocol\n\n## Fanout\nEach node picks `k` random peers every round.\n",
        )
        self.assertEqual(saved["note_file"], "HLD/Cluster Communication/Gossip Protocol.md")
        self.assertTrue(saved["exists_on_disk"])
        disk_path = Path(saved["abs_path"])
        self.assertTrue(disk_path.is_file())

        disk_path.write_text(
            "# Gossip Protocol\n\n## Epidemic Spread\nConverges in O(log N) rounds.\n",
            encoding="utf-8",
        )
        refreshed = self.kb.get_concept_markdown(gossip["id"])
        self.assertIn("O(log N) rounds", refreshed["content"])

        matches = self.kb.search_topics("Epidemic Spread", include_content=True)
        self.assertEqual([t["name"] for t in matches], ["Cluster Communication"])

        t_doc = self.kb.save_topic_markdown(comm["id"], "# Cluster Communication\n\nOverview notes.")
        self.assertEqual(t_doc["note_file"], "HLD/Cluster Communication.md")
        self.assertTrue(Path(t_doc["abs_path"]).is_file())

        with self.assertRaises(ValidationError):
            self.kb.save_concept_markdown(gossip["id"], "bad", filename="../escape.md")

    def test_same_subject_filename_collision_suggestions_and_cleanup(self) -> None:
        hld = self.kb.create_subject("HLD", "System Design")
        comm = self.kb.create_topic(hld["id"], "Cluster Communication")
        repl = self.kb.create_topic(hld["id"], "Replication")
        db_subj = self.kb.create_subject("Databases")
        db_topic = self.kb.create_topic(db_subj["id"], "Consensus")

        c1 = self.kb.add_concept(comm["id"], "Gossip")
        doc1 = self.kb.save_concept_markdown(c1["id"], "# Gossip v1", filename="gossip.md")
        p1 = Path(doc1["abs_path"])
        self.assertTrue(p1.is_file())

        c2 = self.kb.add_concept(repl["id"], "SWIM")
        # Same filename inside the same subject (different topic) must fail and suggest -part2
        with self.assertRaises(FilenameConflictError) as ctx1:
            self.kb.save_concept_markdown(c2["id"], "# Overwrite attempt", filename="gossip.md")
        self.assertEqual(ctx1.exception.conflicting_filename, "gossip.md")
        self.assertEqual(ctx1.exception.suggested_filename, "gossip-part2.md")
        self.assertEqual(p1.read_text(encoding="utf-8"), "# Gossip v1")
        self.assertEqual(self.kb.get_concept(c2["id"])["note_file"], "")

        # Save c2 under -part2, then confirm next collision suggests -part3
        doc2 = self.kb.save_concept_markdown(c2["id"], "# SWIM notes", filename="gossip-part2.md")
        p2 = Path(doc2["abs_path"])
        self.assertTrue(p2.is_file())

        c3 = self.kb.add_concept(repl["id"], "Phi Accrual")
        with self.assertRaises(FilenameConflictError) as ctx2:
            self.kb.save_concept_markdown(c3["id"], "# Phi notes", filename="gossip-part2.md")
        self.assertEqual(ctx2.exception.suggested_filename, "gossip-part3.md")

        # Another subject CAN still use gossip.md
        c_other = self.kb.add_concept(db_topic["id"], "Raft Gossip")
        doc_other = self.kb.save_concept_markdown(c_other["id"], "# Raft gossip", filename="gossip.md")
        self.assertTrue(Path(doc_other["abs_path"]).is_file())

        # Pre-validation avoids inserting partial concept/daily_log rows when filename collides
        before_concepts = len(self.kb.get_topic(repl["id"])["concepts"])
        with self.assertRaises(FilenameConflictError) as ctx_add:
            self.kb.add_concept(
                repl["id"],
                "Vector Clocks",
                create_note_file=True,
                study_markdown="# Vector Clocks",
                note_filename="gossip.md",
            )
        self.assertEqual(ctx_add.exception.suggested_filename, "gossip-part3.md")
        self.assertEqual(len(self.kb.get_topic(repl["id"])["concepts"]), before_concepts)

        before_logs = len(self.kb.get_day_overview("2026-12-19")["logs"])
        with self.assertRaises(FilenameConflictError):
            self.kb.create_daily_log(
                learned_date="2026-12-19",
                topic_id=repl["id"],
                title="Conflicting daily log",
                new_concepts=[
                    {
                        "title": "Merkle Tree",
                        "create_note_file": True,
                        "note_filename": "gossip.md",
                    }
                ],
            )
        self.assertEqual(len(self.kb.get_day_overview("2026-12-19")["logs"]), before_logs)

        # Renaming a note to a new path deletes the old .md file
        doc2_moved = self.kb.save_concept_markdown(c2["id"], "# SWIM moved", filename="swim-v2.md")
        p2_moved = Path(doc2_moved["abs_path"])
        self.assertFalse(p2.exists())
        self.assertTrue(p2_moved.is_file())

        # Deleting topic deletes its concepts and their .md files + empty folders
        topic_doc = self.kb.save_topic_markdown(comm["id"], "# Cluster Comm", filename="cluster-comm.md")
        p_topic_doc = Path(topic_doc["abs_path"])
        self.assertTrue(p_topic_doc.is_file())
        self.kb.delete_topic(comm["id"])
        self.assertFalse(p1.exists())
        self.assertFalse(p_topic_doc.exists())

        # Deleting concept deletes its .md file
        self.kb.delete_concept(c2["id"])
        self.assertFalse(p2_moved.exists())

        # Deleting subject cleans up any remaining topic/concept .md files in that subject
        repl_topic_doc = self.kb.save_topic_markdown(repl["id"], "# Replication Guide")
        p_repl = Path(repl_topic_doc["abs_path"])
        self.assertTrue(p_repl.is_file())
        self.kb.delete_subject(hld["id"])
        self.assertFalse(p_repl.exists())
        self.assertFalse((self.kb.notes_dir / "HLD").exists())

    def test_external_disk_edits_indexed_immediately_by_fts5_search(self) -> None:
        hld = self.kb.create_subject("HLD", "Distributed Systems")
        comm = self.kb.create_topic(hld["id"], "Membership Protocols")
        topic_doc = self.kb.save_topic_markdown(comm["id"], "# Membership\n\nInitial overview.")
        gossip = self.kb.add_concept(
            comm["id"],
            "SWIM Protocol",
            explanation="Weakly consistent infection-style process group.",
            create_note_file=True,
        )
        concept_path = Path(gossip["abs_note_path"])
        topic_path = Path(topic_doc["abs_path"])

        # Simulate external edits directly on disk (e.g. VS Code) WITHOUT opening the topic/concept first
        concept_path.write_text(
            "# SWIM Protocol\n\nSuspicion subprotocol prevents false failure detection across multi-rack clusters.\n",
            encoding="utf-8",
        )
        topic_path.write_text(
            "# Membership\n\nCombines failure detectors with piggybacked dissemination waves.\n",
            encoding="utf-8",
        )

        # Multi-word non-adjacent FTS5 query must match externally edited concept .md immediately
        topic_hits = self.kb.search_topics("suspicion clusters", include_content=True)
        self.assertEqual([t["name"] for t in topic_hits], ["Membership Protocols"])
        self.assertTrue(topic_hits[0]["match_snippet"])
        self.assertIn("Suspicion", topic_hits[0]["match_snippet"])

        # Multi-word query hitting topic .md edited on disk must match in search_all immediately
        unified = self.kb.search_all("failure piggybacked")
        self.assertEqual([t["name"] for t in unified["related_topics_by_content"]], ["Membership Protocols"])

        # Direct concept search returns FTS5 snippet too
        unified_c = self.kb.search_all("suspicion clusters")
        self.assertEqual(len(unified_c["concepts"]), 1)
        self.assertEqual(unified_c["concepts"][0]["id"], gossip["id"])
        self.assertIn("Suspicion", unified_c["concepts"][0]["match_snippet"])

        # Edit topic .md again and confirm old deleted phrase no longer falsely matches
        topic_path.write_text("# Membership\n\nCompletely rewritten heartbeating notes.\n", encoding="utf-8")
        stale = self.kb.search_topics("piggybacked", include_content=True)
        self.assertEqual(stale, [])
        fresh = self.kb.search_topics("heartbeating", include_content=True)
        self.assertEqual([t["name"] for t in fresh], ["Membership Protocols"])

        # Rebuild/migration on an already-populated DB works seamlessly on re-init
        reopened = self.kb.__class__(self.db_path, notes_dir=self.kb.notes_dir)
        self.assertEqual(
            [t["name"] for t in reopened.search_topics("heartbeating", include_content=True)],
            ["Membership Protocols"],
        )

    def test_note_image_assets_storage_deduplication_and_traversal_guards(self) -> None:
        tiny_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
        b64 = base64.b64encode(tiny_png).decode("ascii")

        first = self.kb.save_note_asset("arch diagram.png", f"data:image/png;base64,{b64}", subfolder="HLD/Cluster Topic")
        self.assertTrue(first["url"].startswith("/api/notes/assets/HLD/Cluster%20Topic/"))
        self.assertTrue(first["markdown"].startswith("![arch diagram](/api/notes/assets/"))
        resolved = self.kb.resolve_note_asset(first["asset_path"])
        self.assertTrue(resolved.is_file())
        self.assertEqual(resolved.read_bytes(), tiny_png)

        second = self.kb.save_note_asset("arch diagram.png", b64, subfolder="HLD/Cluster Topic")
        self.assertNotEqual(first["asset_path"], second["asset_path"])
        self.assertIn("-part2.png", second["asset_path"])

        with self.assertRaises(ValidationError):
            self.kb.save_note_asset("xss.svg", base64.b64encode(b"<svg/>").decode("ascii"))

        with self.assertRaises(ValidationError):
            self.kb.resolve_note_asset("../escape.png")

        with self.assertRaises(NotFoundError):
            self.kb.resolve_note_asset("HLD/missing.png")

    def test_note_highlights_crud_validation_cascade_and_json_restore(self) -> None:
        subj = self.kb.create_subject("Backend", "Node & Express")
        topic = self.kb.create_topic(
            subj["id"],
            "Express Responses",
            notes="Always set `res.status(code)` before sending JSON.\n\nClients inspect status codes first.",
        )
        concept = self.kb.add_concept(
            topic["id"],
            "res.status()",
            study_markdown="# res.status(code)\n\nImportant: res.status() does not send by itself.",
        )

        hl_topic = self.kb.create_highlight(
            "topic",
            topic["id"],
            "res.status(code) before sending JSON.",
            prefix_context="Always set ",
            suffix_context="\nClients inspect",
            start_offset=11,
            end_offset=47,
            color="sage",
            note="Critical chaining reminder",
        )
        self.assertEqual(hl_topic["color"], "sage")
        self.assertEqual(hl_topic["note"], "Critical chaining reminder")

        hl_concept = self.kb.create_highlight(
            "concept",
            concept["id"],
            "res.status() does not send by itself.",
            start_offset=29,
            end_offset=66,
            color="amber",
        )
        self.assertEqual(hl_concept["target_type"], "concept")

        # Embedded inside topic, topic markdown, and concept markdown getters
        full_topic = self.kb.get_topic(topic["id"])
        self.assertEqual(len(full_topic["highlights"]), 1)
        self.assertEqual(full_topic["highlights"][0]["id"], hl_topic["id"])
        self.assertEqual(len(self.kb.get_topic_markdown(topic["id"])["highlights"]), 1)
        self.assertEqual(len(self.kb.get_concept_markdown(concept["id"])["highlights"]), 1)

        # Update color & note
        updated = self.kb.update_highlight(hl_concept["id"], color="rose", note="Must chain .json()")
        self.assertEqual(updated["color"], "rose")
        self.assertEqual(updated["note"], "Must chain .json()")

        # Validation guards
        with self.assertRaises(ValidationError):
            self.kb.create_highlight("topic", topic["id"], "   \n  ")
        with self.assertRaises(ValidationError):
            self.kb.create_highlight("topic", topic["id"], "valid", color="neon")
        with self.assertRaises(ValidationError):
            self.kb.create_highlight("daily_log", topic["id"], "valid")
        with self.assertRaises(ValidationError):
            self.kb.create_highlight("topic", topic["id"], "valid", start_offset=10, end_offset=5)
        with self.assertRaises(NotFoundError):
            self.kb.create_highlight("topic", 99999, "missing")

        # JSON backup & restore preserves highlights idempotently
        backup = self.kb.export_json()
        kb2_dir = Path(self.tmp.name) / "hl_restore"
        kb2_dir.mkdir()
        kb2 = self.kb.__class__(kb2_dir / "kb.db", notes_dir=kb2_dir / "notes")
        kb2.import_json(backup)
        kb2.import_json(backup)
        restored_topic = kb2.list_topics()[0]
        self.assertEqual(len(kb2.list_highlights("topic", restored_topic["id"])), 1)
        restored_concepts = kb2.get_topic(restored_topic["id"])["concepts"]
        self.assertEqual(len(kb2.list_highlights("concept", restored_concepts[0]["id"])), 1)

        # Concept deletion removes concept highlights; topic deletion removes topic highlights
        self.kb.delete_concept(concept["id"])
        with self.kb._connect() as conn:
            rem_c = conn.execute(
                "SELECT COUNT(*) FROM note_highlights WHERE target_type = 'concept' AND target_id = ?",
                (concept["id"],),
            ).fetchone()[0]
        self.assertEqual(rem_c, 0)

        self.kb.delete_subject(subj["id"])
        with self.kb._connect() as conn:
            rem_all = conn.execute("SELECT COUNT(*) FROM note_highlights").fetchone()[0]
        self.assertEqual(rem_all, 0)

    def test_topic_uploaded_note_file_validation_and_txt_to_md(self) -> None:
        subj = self.kb.create_subject("Web", "Web Architecture")

        # Valid .txt upload converts cleanly to notes/<Subject>/<name>.md
        created = self.kb.create_topic(
            subj["id"],
            "HTTP Caching",
            notes="# HTTP Caching\n\nETag & Cache-Control basics.",
            create_note_file=True,
            uploaded_filename="http_caching.txt",
        )
        self.assertEqual(created["note_file"], "Web/http_caching.md")
        self.assertTrue(Path(created["abs_note_path"]).is_file())

        # Valid .md upload also works with custom note_filename
        created_md = self.kb.create_topic(
            subj["id"],
            "TLS Handshake",
            notes="# TLS 1.3\n\n1-RTT key exchange.",
            create_note_file=True,
            note_filename="tls_guide.md",
            uploaded_filename="raw-notes.md",
        )
        self.assertEqual(created_md["note_file"], "Web/tls_guide.md")

        # Reject invalid extensions (.pdf, .png, .markdown, no extension, blank stem)
        for bad_name in ("slides.pdf", "img.png", "doc.markdown", "README", ".md", "../evil.md", "CON.txt"):
            with self.assertRaises(ValidationError, msg=f"Expected ValidationError for {bad_name}"):
                self.kb.create_topic(
                    subj["id"],
                    f"Bad {bad_name}",
                    notes="valid text",
                    create_note_file=True,
                    uploaded_filename=bad_name,
                )

        # Reject binary null bytes, control chars, blank upload, and >5 MB content
        with self.assertRaises(ValidationError):
            self.kb.create_topic(
                subj["id"],
                "Binary Upload",
                notes="abc\x00def",
                create_note_file=True,
                uploaded_filename="binary.txt",
            )
        with self.assertRaises(ValidationError):
            self.kb.create_topic(
                subj["id"],
                "Blank Upload",
                notes="   \n\t ",
                create_note_file=True,
                uploaded_filename="blank.md",
            )
        with self.assertRaises(ValidationError):
            self.kb.create_topic(
                subj["id"],
                "Huge Upload",
                notes="x" * (5 * 1024 * 1024 + 10),
                create_note_file=True,
                uploaded_filename="huge.md",
            )
        # Ensure none of the invalid topics were left in SQLite
        self.assertEqual(len(self.kb.list_topics(subject_id=subj["id"])), 2)
