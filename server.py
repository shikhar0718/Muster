"""Local HTTP server and REST API for My Knowledge Base."""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import re
import socket
import subprocess
import sys
import threading
import urllib.parse
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from kb_core import (
    ExternalTimeError,
    KnowledgeBase,
    KnowledgeBaseError,
    NotFoundError,
    ValidationError,
    get_external_time_info,
)

FRONTEND_DIST_DIR = Path(__file__).resolve().parent / "frontend" / "dist"
EXPORT_DIR = Path(__file__).resolve().parent / "exports"
MAX_BODY_BYTES = 2 * 1024 * 1024


def _parse_int(value: str | None, field: str) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except ValueError as exc:
        raise ValidationError(f"Invalid integer for '{field}': {value}") from exc


def _open_local_markdown_file(path: Path) -> None:
    """Open an existing verified Markdown file inside notes_dir in the OS default app."""
    if not path.is_file():
        raise NotFoundError(f"Markdown file does not exist on disk: {path.name}")
    if sys.platform.startswith("win"):
        os.startfile(str(path))  # type: ignore[attr-defined]
    elif sys.platform == "darwin":
        subprocess.Popen(["open", str(path)])
    else:
        subprocess.Popen(["xdg-open", str(path)])


def create_handler(kb: KnowledgeBase, web_dir: Path = FRONTEND_DIST_DIR, export_dir: Path = EXPORT_DIR):
    """Build a request handler class bound to a KnowledgeBase instance."""
    resolved_web_dir = web_dir

    class KBRequestHandler(BaseHTTPRequestHandler):
        server_version = "MyKnowledgeBase/1.0"

        def log_message(self, format: str, *args: Any) -> None:
            # Keep server output concise; override default noisy stderr if needed
            super().log_message(format, *args)

        def _send_cors_headers(self) -> None:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")

        def do_OPTIONS(self) -> None:
            self.send_response(HTTPStatus.NO_CONTENT)
            self._send_cors_headers()
            self.end_headers()

        def _send_json(
            self,
            status: int,
            payload: Any,
            extra_headers: dict[str, str] | None = None,
        ) -> None:
            body = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self._send_cors_headers()
            if extra_headers:
                for key, val in extra_headers.items():
                    self.send_header(key, val)
            self.end_headers()
            self.wfile.write(body)

        def _send_markdown_download(self, filename: str, content: str) -> None:
            data = content.encode("utf-8")
            safe_name = Path(filename or "note.md").name.replace('"', "")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/markdown; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Content-Disposition", f'attachment; filename="{safe_name}"')
            self._send_cors_headers()
            self.end_headers()
            self.wfile.write(data)

        def _read_json_body(self) -> dict[str, Any]:
            length_hdr = self.headers.get("Content-Length")
            if not length_hdr:
                return {}
            try:
                length = int(length_hdr)
            except ValueError as exc:
                raise ValidationError("Invalid Content-Length header.") from exc
            if length <= 0:
                return {}
            if length > MAX_BODY_BYTES:
                raise ValidationError("Request payload exceeds 2 MB limit.")
            raw = self.rfile.read(length)
            try:
                parsed = json.loads(raw.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                raise ValidationError("Request body must be valid JSON.") from exc
            if not isinstance(parsed, dict):
                raise ValidationError("JSON body must be an object.")
            return parsed

        def _serve_static(self, rel_path: str) -> None:
            clean_rel = rel_path.lstrip("/\\")
            target = (resolved_web_dir / clean_rel).resolve()
            try:
                target.relative_to(resolved_web_dir.resolve())
            except ValueError:
                self._send_json(HTTPStatus.FORBIDDEN, {"error": "Forbidden"})
                return
            if not target.is_file():
                if clean_rel == "index.html":
                    self._send_json(
                        HTTPStatus.SERVICE_UNAVAILABLE,
                        {
                            "error": "Frontend bundle not found. Build it with: cd frontend && npm install && npm run build"
                        },
                    )
                    return
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "File not found"})
                return
            content_type, _ = mimetypes.guess_type(str(target))
            if target.suffix == ".js":
                content_type = "application/javascript; charset=utf-8"
            elif target.suffix == ".css":
                content_type = "text/css; charset=utf-8"
            elif target.suffix == ".html":
                content_type = "text/html; charset=utf-8"
            elif target.suffix == ".svg":
                content_type = "image/svg+xml"
            data = target.read_bytes()
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", content_type or "application/octet-stream")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def _handle_error(self, exc: Exception) -> None:
            if isinstance(exc, NotFoundError):
                self._send_json(HTTPStatus.NOT_FOUND, {"error": str(exc)})
            elif isinstance(exc, ExternalTimeError):
                self._send_json(HTTPStatus.SERVICE_UNAVAILABLE, {"error": str(exc)})
            elif isinstance(exc, ValidationError):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            elif isinstance(exc, KnowledgeBaseError):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            else:
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": f"Internal error: {exc}"})

        def do_GET(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path
            qs = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)

            if not path.startswith("/api/"):
                if path in ("", "/"):
                    self._serve_static("index.html")
                else:
                    self._serve_static(path)
                return

            try:
                self._route_get(path, qs)
            except Exception as exc:
                self._handle_error(exc)

        def do_POST(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            try:
                body = self._read_json_body()
                self._route_post(parsed.path, body)
            except Exception as exc:
                self._handle_error(exc)

        def do_PUT(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            try:
                body = self._read_json_body()
                self._route_put(parsed.path, body)
            except Exception as exc:
                self._handle_error(exc)

        def do_PATCH(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            try:
                body = self._read_json_body()
                self._route_patch(parsed.path, body)
            except Exception as exc:
                self._handle_error(exc)

        def do_DELETE(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            try:
                self._route_delete(parsed.path)
            except Exception as exc:
                self._handle_error(exc)

        # --------------------------------------------------------------
        # Routing
        # --------------------------------------------------------------

        def _route_get(self, path: str, qs: dict[str, list[str]]) -> None:
            def arg(name: str) -> str | None:
                vals = qs.get(name)
                return vals[0] if vals else None

            if path == "/api/time":
                force = (arg("refresh") or "").lower() in ("1", "true", "yes")
                self._send_json(HTTPStatus.OK, get_external_time_info(force_refresh=force))
                return

            if path == "/api/dashboard":
                self._send_json(HTTPStatus.OK, kb.get_dashboard())
                return

            if path == "/api/subjects":
                self._send_json(HTTPStatus.OK, {"subjects": kb.list_subjects()})
                return

            if m := re.fullmatch(r"/api/subjects/(\d+)", path):
                self._send_json(HTTPStatus.OK, kb.get_subject(int(m.group(1))))
                return

            if path == "/api/topics":
                subj_id = _parse_int(arg("subject_id"), "subject_id")
                tag = arg("tag")
                self._send_json(HTTPStatus.OK, {"topics": kb.list_topics(subject_id=subj_id, tag=tag)})
                return

            if path == "/api/topics/search":
                q = arg("q") or ""
                subj_id = _parse_int(arg("subject_id"), "subject_id")
                include_content = (arg("include_content") or "").lower() in ("1", "true", "yes")
                results = kb.search_topics(q, subject_id=subj_id, include_content=include_content)
                self._send_json(HTTPStatus.OK, {"query": q, "topics": results})
                return

            if m := re.fullmatch(r"/api/topics/(\d+)/markdown/download", path):
                doc = kb.get_topic_markdown(int(m.group(1)))
                fname = doc["note_file"] or f"{doc['title']}.md"
                self._send_markdown_download(fname, doc["content"])
                return

            if m := re.fullmatch(r"/api/topics/(\d+)/markdown", path):
                self._send_json(HTTPStatus.OK, kb.get_topic_markdown(int(m.group(1))))
                return

            if m := re.fullmatch(r"/api/concepts/(\d+)/markdown/download", path):
                doc = kb.get_concept_markdown(int(m.group(1)))
                fname = doc["note_file"] or f"{doc['title']}.md"
                self._send_markdown_download(fname, doc["content"])
                return

            if m := re.fullmatch(r"/api/concepts/(\d+)/markdown", path):
                self._send_json(HTTPStatus.OK, kb.get_concept_markdown(int(m.group(1))))
                return

            if m := re.fullmatch(r"/api/topics/(\d+)", path):
                self._send_json(HTTPStatus.OK, kb.get_topic(int(m.group(1))))
                return

            if m := re.fullmatch(r"/api/daily/(\d+)", path):
                self._send_json(HTTPStatus.OK, kb.get_daily_log(int(m.group(1))))
                return

            if path == "/api/daily":
                target_date = arg("date")
                self._send_json(HTTPStatus.OK, kb.get_day_overview(target_date))
                return

            if path == "/api/daily/days":
                month = arg("month")
                limit = _parse_int(arg("limit"), "limit") or 90
                self._send_json(HTTPStatus.OK, {"days": kb.list_learning_days(month=month, limit=limit)})
                return

            if path == "/api/search":
                q = arg("q") or ""
                self._send_json(HTTPStatus.OK, kb.search_all(q))
                return

            if path == "/api/export/json":
                data = kb.export_json()
                self._send_json(
                    HTTPStatus.OK,
                    data,
                    extra_headers={"Content-Disposition": 'attachment; filename="knowledge_base_export.json"'},
                )
                return

            self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown endpoint: {path}"})

        def _try_save_markdown(self, path: str, body: dict[str, Any]) -> bool:
            if m := re.fullmatch(r"/api/(topics|concepts)/(\d+)/markdown", path):
                entity, raw_id = m.group(1), int(m.group(2))
                saver = kb.save_topic_markdown if entity == "topics" else kb.save_concept_markdown
                saved = saver(raw_id, content=body.get("content", ""), filename=body.get("filename"))
                self._send_json(HTTPStatus.OK, saved)
                return True
            return False

        def _try_open_markdown(self, path: str) -> bool:
            if m := re.fullmatch(r"/api/(topics|concepts)/(\d+)/markdown/open", path):
                entity, raw_id = m.group(1), int(m.group(2))
                if entity == "topics":
                    doc = kb.get_topic_markdown(raw_id)
                    if not doc["note_file"]:
                        doc = kb.save_topic_markdown(raw_id, doc["content"] or f"# {doc['title']}\n\n")
                else:
                    doc = kb.get_concept_markdown(raw_id)
                    if not doc["note_file"]:
                        initial = doc["content"] or kb._default_concept_template(doc["title"], doc.get("explanation", ""))
                        doc = kb.save_concept_markdown(raw_id, initial)
                target = kb.resolve_note_path(doc["note_file"])
                _open_local_markdown_file(target)
                self._send_json(HTTPStatus.OK, {"opened": True, "path": str(target), "note_file": doc["note_file"]})
                return True
            return False

        def _route_post(self, path: str, body: dict[str, Any]) -> None:
            if path == "/api/subjects":
                created = kb.create_subject(
                    name=body.get("name", ""),
                    description=body.get("description", ""),
                    color=body.get("color", ""),
                )
                self._send_json(HTTPStatus.CREATED, created)
                return

            if path == "/api/topics":
                subj_id = _parse_int(
                    str(body["subject_id"]) if body.get("subject_id") is not None else None,
                    "subject_id",
                )
                if subj_id is None and body.get("subject_name"):
                    subj = kb.get_or_create_subject(str(body["subject_name"]))
                    subj_id = int(subj["id"])
                if subj_id is None:
                    raise ValidationError("subject_id or subject_name is required.")
                created = kb.create_topic(
                    subject_id=subj_id,
                    name=body.get("name", ""),
                    summary=body.get("summary", ""),
                    notes=body.get("notes", ""),
                    tags=body.get("tags", ""),
                    create_note_file=bool(body.get("create_note_file")),
                    note_filename=body.get("note_filename"),
                )
                self._send_json(HTTPStatus.CREATED, created)
                return

            if self._try_open_markdown(path) or self._try_save_markdown(path, body):
                return

            if m := re.fullmatch(r"/api/topics/(\d+)/concepts", path):
                topic_id = int(m.group(1))
                created = kb.add_concept(
                    topic_id=topic_id,
                    title=body.get("title", ""),
                    explanation=body.get("explanation", ""),
                    example=body.get("example", ""),
                    mastery=body.get("mastery") or "learning",
                    study_markdown=body.get("study_markdown", ""),
                    create_note_file=bool(body.get("create_note_file")),
                    note_filename=body.get("note_filename"),
                )
                self._send_json(HTTPStatus.CREATED, created)
                return

            if m := re.fullmatch(r"/api/topics/(\d+)/resources", path):
                topic_id = int(m.group(1))
                created = kb.add_resource(
                    topic_id=topic_id,
                    title=body.get("title", ""),
                    url=body.get("url", ""),
                    kind=body.get("kind") or "note",
                    notes=body.get("notes", ""),
                )
                self._send_json(HTTPStatus.CREATED, created)
                return

            if m := re.fullmatch(r"/api/topics/(\d+)/relations", path):
                topic_id = int(m.group(1))
                related_id = _parse_int(
                    str(body["related_topic_id"]) if body.get("related_topic_id") is not None else None,
                    "related_topic_id",
                )
                if related_id is None:
                    raise ValidationError("related_topic_id is required.")
                kb.link_related_topics(topic_id, related_id, body.get("relation_note", ""))
                self._send_json(HTTPStatus.OK, kb.get_topic(topic_id))
                return

            if path == "/api/daily":
                topic_id = _parse_int(
                    str(body["topic_id"]) if body.get("topic_id") not in (None, "") else None,
                    "topic_id",
                )
                subject_id = _parse_int(
                    str(body["subject_id"]) if body.get("subject_id") not in (None, "") else None,
                    "subject_id",
                )
                created = kb.create_daily_log(
                    learned_date=body.get("learned_date"),
                    topic_id=topic_id,
                    subject_id=subject_id,
                    subject_name=body.get("subject_name"),
                    topic_name=body.get("topic_name"),
                    title=body.get("title", ""),
                    notes=body.get("notes", ""),
                    concepts_summary=body.get("concepts_summary", ""),
                    duration_minutes=body.get("duration_minutes"),
                    new_concepts=body.get("new_concepts"),
                )
                self._send_json(HTTPStatus.CREATED, created)
                return

            if path == "/api/export/markdown":
                result = kb.export_markdown(export_dir)
                self._send_json(HTTPStatus.OK, result)
                return

            if path == "/api/seed":
                result = kb.seed_sample_data()
                self._send_json(HTTPStatus.CREATED, result)
                return

            self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown endpoint: {path}"})

        def _route_put(self, path: str, body: dict[str, Any]) -> None:
            if self._try_save_markdown(path, body):
                return

            self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown endpoint: {path}"})

        def _route_patch(self, path: str, body: dict[str, Any]) -> None:
            if m := re.fullmatch(r"/api/subjects/(\d+)", path):
                updated = kb.update_subject(
                    int(m.group(1)),
                    name=body.get("name"),
                    description=body.get("description"),
                    color=body.get("color"),
                )
                self._send_json(HTTPStatus.OK, updated)
                return

            if m := re.fullmatch(r"/api/topics/(\d+)/markdown/download", path):
                doc = kb.get_topic_markdown(int(m.group(1)))
                fname = doc["note_file"] or f"{doc['title']}.md"
                self._send_markdown_download(fname, doc["content"])
                return

            if m := re.fullmatch(r"/api/topics/(\d+)/markdown", path):
                self._send_json(HTTPStatus.OK, kb.get_topic_markdown(int(m.group(1))))
                return

            if m := re.fullmatch(r"/api/concepts/(\d+)/markdown/download", path):
                doc = kb.get_concept_markdown(int(m.group(1)))
                fname = doc["note_file"] or f"{doc['title']}.md"
                self._send_markdown_download(fname, doc["content"])
                return

            if m := re.fullmatch(r"/api/concepts/(\d+)/markdown", path):
                self._send_json(HTTPStatus.OK, kb.get_concept_markdown(int(m.group(1))))
                return

            if m := re.fullmatch(r"/api/topics/(\d+)", path):
                subj_id = (
                    _parse_int(str(body["subject_id"]), "subject_id")
                    if body.get("subject_id") is not None
                    else None
                )
                updated = kb.update_topic(
                    int(m.group(1)),
                    subject_id=subj_id,
                    name=body.get("name"),
                    summary=body.get("summary"),
                    notes=body.get("notes"),
                    tags=body.get("tags"),
                )
                self._send_json(HTTPStatus.OK, updated)
                return

            if m := re.fullmatch(r"/api/concepts/(\d+)", path):
                updated = kb.update_concept(
                    int(m.group(1)),
                    title=body.get("title"),
                    explanation=body.get("explanation"),
                    example=body.get("example"),
                    mastery=body.get("mastery"),
                )
                self._send_json(HTTPStatus.OK, updated)
                return

            if m := re.fullmatch(r"/api/daily/(\d+)", path):
                topic_id = (
                    _parse_int(str(body["topic_id"]), "topic_id")
                    if body.get("topic_id") not in (None, "")
                    else None
                )
                clear_duration = "duration_minutes" in body and body["duration_minutes"] in (None, "")
                updated = kb.update_daily_log(
                    int(m.group(1)),
                    learned_date=body.get("learned_date"),
                    topic_id=topic_id,
                    title=body.get("title"),
                    notes=body.get("notes"),
                    concepts_summary=body.get("concepts_summary"),
                    duration_minutes=None if clear_duration else body.get("duration_minutes"),
                    clear_duration=clear_duration,
                )
                self._send_json(HTTPStatus.OK, updated)
                return

            self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown endpoint: {path}"})

        def _route_delete(self, path: str) -> None:
            if m := re.fullmatch(r"/api/subjects/(\d+)", path):
                kb.delete_subject(int(m.group(1)))
                self._send_json(HTTPStatus.OK, {"deleted": True})
                return

            if m := re.fullmatch(r"/api/topics/(\d+)/markdown/download", path):
                doc = kb.get_topic_markdown(int(m.group(1)))
                fname = doc["note_file"] or f"{doc['title']}.md"
                self._send_markdown_download(fname, doc["content"])
                return

            if m := re.fullmatch(r"/api/topics/(\d+)/markdown", path):
                self._send_json(HTTPStatus.OK, kb.get_topic_markdown(int(m.group(1))))
                return

            if m := re.fullmatch(r"/api/concepts/(\d+)/markdown/download", path):
                doc = kb.get_concept_markdown(int(m.group(1)))
                fname = doc["note_file"] or f"{doc['title']}.md"
                self._send_markdown_download(fname, doc["content"])
                return

            if m := re.fullmatch(r"/api/concepts/(\d+)/markdown", path):
                self._send_json(HTTPStatus.OK, kb.get_concept_markdown(int(m.group(1))))
                return

            if m := re.fullmatch(r"/api/topics/(\d+)", path):
                kb.delete_topic(int(m.group(1)))
                self._send_json(HTTPStatus.OK, {"deleted": True})
                return

            if m := re.fullmatch(r"/api/concepts/(\d+)", path):
                kb.delete_concept(int(m.group(1)))
                self._send_json(HTTPStatus.OK, {"deleted": True})
                return

            if m := re.fullmatch(r"/api/resources/(\d+)", path):
                kb.delete_resource(int(m.group(1)))
                self._send_json(HTTPStatus.OK, {"deleted": True})
                return

            if m := re.fullmatch(r"/api/topics/(\d+)/relations/(\d+)", path):
                kb.unlink_related_topics(int(m.group(1)), int(m.group(2)))
                self._send_json(HTTPStatus.OK, {"deleted": True})
                return

            if m := re.fullmatch(r"/api/daily/(\d+)", path):
                kb.delete_daily_log(int(m.group(1)))
                self._send_json(HTTPStatus.OK, {"deleted": True})
                return

            self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown endpoint: {path}"})

    return KBRequestHandler


class ExclusiveHTTPServer(ThreadingHTTPServer):
    """ThreadingHTTPServer that prevents duplicate port hijacking on Windows."""

    allow_reuse_address = not sys.platform.startswith("win")

    def server_bind(self) -> None:
        if sys.platform.startswith("win") and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def create_server(
    host: str = "127.0.0.1",
    port: int = 8000,
    db_path: str | Path | None = None,
    export_dir: Path = EXPORT_DIR,
) -> ThreadingHTTPServer:
    """Instantiate an ExclusiveHTTPServer for the Knowledge Base app."""
    kb = KnowledgeBase(db_path=db_path)
    handler = create_handler(kb, export_dir=export_dir)
    return ExclusiveHTTPServer((host, port), handler)


def run_server(
    host: str = "127.0.0.1",
    port: int = 8000,
    db_path: str | Path | None = None,
    open_browser: bool = False,
) -> None:
    """Start the HTTP server and block until interrupted."""
    try:
        server = create_server(host=host, port=port, db_path=db_path)
    except OSError as exc:
        print(
            f"Error: Could not bind http://{host}:{port} ({exc}).\n"
            f"Another server process may already be running on port {port}. "
            "Close that terminal or stop the older python process, then try again.",
            file=sys.stderr,
        )
        raise SystemExit(1) from exc
    actual_port = server.server_address[1]
    url = f"http://{host}:{actual_port}"
    print(f"My Knowledge Base is running at {url}")
    print(f"Database: {Path(db_path) if db_path else KnowledgeBase().db_path}")
    if not (FRONTEND_DIST_DIR / "index.html").is_file():
        print(
            "Warning: frontend/dist/ is not built yet. "
            "Run 'cd frontend && npm install && npm run build' (or use 'npm run dev').",
            file=sys.stderr,
        )
    print("Press Ctrl+C to stop.")
    if open_browser:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
    finally:
        server.server_close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the My Knowledge Base web server.")
    parser.add_argument("--host", default="127.0.0.1", help="Host interface to bind (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8000, help="Port to listen on (default: 8000)")
    parser.add_argument("--db", default=None, help="Optional SQLite database path")
    parser.add_argument("--open", action="store_true", help="Open the app in the default browser")
    args = parser.parse_args()
    run_server(host=args.host, port=args.port, db_path=args.db, open_browser=args.open)


if __name__ == "__main__":
    main()
