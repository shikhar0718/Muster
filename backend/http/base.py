"""Shared HTTP handler helpers, static file serving, and ExclusiveHTTPServer."""

from __future__ import annotations

import json
import mimetypes
import os
import socket
import subprocess
import sys
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from ..config import MAX_BODY_BYTES
from ..exceptions import (
    ExternalTimeError,
    FilenameConflictError,
    KnowledgeBaseError,
    NotFoundError,
    ValidationError,
)


def parse_int(value: str | None, field: str) -> int | None:
    """Parse an optional query/body string into an integer."""
    if value is None or value == "":
        return None
    try:
        return int(value)
    except ValueError as exc:
        raise ValidationError(f"Invalid integer for '{field}': {value}") from exc


def open_local_markdown_file(path: Path) -> None:
    """Open an existing verified Markdown file inside notes_dir in the OS default app."""
    if not path.is_file():
        raise NotFoundError(f"Markdown file does not exist on disk: {path.name}")
    if sys.platform.startswith("win"):
        os.startfile(str(path))  # type: ignore[attr-defined]
    elif sys.platform == "darwin":
        subprocess.Popen(["open", str(path)])
    else:
        subprocess.Popen(["xdg-open", str(path)])


class ExclusiveHTTPServer(ThreadingHTTPServer):
    """ThreadingHTTPServer that prevents duplicate port hijacking on Windows."""

    allow_reuse_address = not sys.platform.startswith("win")

    def server_bind(self) -> None:
        if sys.platform.startswith("win") and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class KBHandlerBase(BaseHTTPRequestHandler):
    """Base HTTP handler implementing CORS, JSON responses, static assets, and error mapping."""

    server_version = "MyKnowledgeBase/1.0"
    web_dir: Path

    def log_message(self, format: str, *args: Any) -> None:
        if sys.stderr is None:
            return
        super().log_message(format, *args)

    def _extract_trusted_origin(self) -> str | None:
        raw_origin = (self.headers.get("Origin") or "").strip()
        if not raw_origin:
            return None
        try:
            parsed = urllib.parse.urlparse(raw_origin)
        except ValueError:
            return None
        if parsed.scheme not in ("http", "https"):
            return None
        if parsed.username or parsed.password:
            return None
        if parsed.path not in ("", "/") or parsed.params or parsed.query or parsed.fragment:
            return None
        host = (parsed.hostname or "").lower()
        if host not in ("localhost", "127.0.0.1", "::1"):
            return None
        return f"{parsed.scheme}://{parsed.netloc}"

    def enforce_localhost_origin(self) -> bool:
        raw_origin = (self.headers.get("Origin") or "").strip()
        if not raw_origin:
            return True
        if self._extract_trusted_origin() is not None:
            return True
        self.send_json(HTTPStatus.FORBIDDEN, {"error": "Untrusted origin rejected."})
        return False

    def _send_cors_headers(self) -> None:
        self.send_header("Vary", "Origin")
        trusted = self._extract_trusted_origin()
        if trusted:
            self.send_header("Access-Control-Allow-Origin", trusted)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self) -> None:
        if not self.enforce_localhost_origin():
            return
        self.send_response(HTTPStatus.NO_CONTENT)
        self._send_cors_headers()
        self.end_headers()

    def send_json(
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

    def send_markdown_download(self, filename: str, content: str) -> None:
        data = content.encode("utf-8")
        safe_name = Path(filename or "note.md").name.replace('"', "")
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "text/markdown; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Content-Disposition", f'attachment; filename="{safe_name}"')
        self._send_cors_headers()
        self.end_headers()
        self.wfile.write(data)

    def send_binary_asset(self, target: Path) -> None:
        ext_map = {
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".gif": "image/gif",
            ".webp": "image/webp",
        }
        content_type = ext_map.get(target.suffix.lower())
        if not content_type:
            content_type, _ = mimetypes.guess_type(str(target))
        data = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "public, max-age=3600")
        self.send_header("X-Content-Type-Options", "nosniff")
        self._send_cors_headers()
        self.end_headers()
        self.wfile.write(data)

    def read_json_body(self) -> dict[str, Any]:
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
            limit_mb = MAX_BODY_BYTES // (1024 * 1024)
            raise ValidationError(f"Request payload exceeds {limit_mb} MB limit.")
        raw = self.rfile.read(length)
        try:
            parsed = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValidationError("Request body must be valid JSON.") from exc
        if not isinstance(parsed, dict):
            raise ValidationError("JSON body must be an object.")
        return parsed

    def serve_static(self, rel_path: str, spa_fallback: bool = True) -> None:
        clean_rel = rel_path.lstrip("/\\")
        web_root = self.web_dir.resolve()
        target = (self.web_dir / clean_rel).resolve()
        try:
            target.relative_to(web_root)
        except ValueError:
            self.send_json(HTTPStatus.FORBIDDEN, {"error": "Forbidden"})
            return
        if not target.is_file():
            is_asset_request = clean_rel == "assets" or clean_rel.startswith(("assets/", "assets\\"))
            has_extension = bool(Path(clean_rel).suffix)
            if clean_rel == "index.html":
                self.send_json(
                    HTTPStatus.SERVICE_UNAVAILABLE,
                    {
                        "error": "Frontend bundle not found. Build it with: cd frontend && npm install && npm run build"
                    },
                )
                return
            if spa_fallback and not is_asset_request and not has_extension:
                index_target = (self.web_dir / "index.html").resolve()
                if not index_target.is_file():
                    self.send_json(
                        HTTPStatus.SERVICE_UNAVAILABLE,
                        {
                            "error": "Frontend bundle not found. Build it with: cd frontend && npm install && npm run build"
                        },
                    )
                    return
                target = index_target
            else:
                self.send_json(HTTPStatus.NOT_FOUND, {"error": "File not found"})
                return
        content_type, _ = mimetypes.guess_type(str(target))
        suffix = target.suffix.lower()
        if suffix == ".js":
            content_type = "application/javascript; charset=utf-8"
        elif suffix == ".css":
            content_type = "text/css; charset=utf-8"
        elif suffix == ".html":
            content_type = "text/html; charset=utf-8"
        elif suffix == ".webmanifest":
            content_type = "application/manifest+json; charset=utf-8"
        elif suffix == ".svg":
            content_type = "image/svg+xml"
        elif suffix == ".png":
            content_type = "image/png"
        elif suffix == ".ico":
            content_type = "image/x-icon"
        elif suffix == ".woff2":
            content_type = "font/woff2"
        elif suffix == ".woff":
            content_type = "font/woff"
        elif suffix == ".ttf":
            content_type = "font/ttf"
        is_immutable_asset = (
            clean_rel.startswith(("assets/", "assets\\")) and suffix != ".html"
        )
        cache_control = (
            "public, max-age=31536000, immutable"
            if is_immutable_asset
            else "no-store"
        )
        data = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", cache_control)
        if clean_rel == "sw.js":
            self.send_header("Service-Worker-Allowed", "/")
        self.end_headers()
        self.wfile.write(data)

    def handle_error(self, exc: Exception) -> None:
        if isinstance(exc, NotFoundError):
            self.send_json(HTTPStatus.NOT_FOUND, {"error": str(exc)})
        elif isinstance(exc, ExternalTimeError):
            self.send_json(HTTPStatus.SERVICE_UNAVAILABLE, {"error": str(exc)})
        elif isinstance(exc, FilenameConflictError):
            self.send_json(
                HTTPStatus.CONFLICT,
                {
                    "error": str(exc),
                    "code": "FILENAME_CONFLICT",
                    "conflicting_filename": exc.conflicting_filename,
                    "suggested_filename": exc.suggested_filename,
                    "existing_path": exc.existing_path,
                },
            )
        elif isinstance(exc, (ValidationError, KnowledgeBaseError)):
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
        else:
            self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": f"Internal error: {exc}"})
