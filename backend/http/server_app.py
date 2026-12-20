"""HTTP server factory and lifecycle runner."""

from __future__ import annotations

import sys
import threading
import urllib.parse
import webbrowser
from http.server import ThreadingHTTPServer
from pathlib import Path

from ..config import EXPORT_DIR, FRONTEND_DIST_DIR
from ..knowledge_base import KnowledgeBase
from .base import ExclusiveHTTPServer, KBHandlerBase
from .routes_get import dispatch_get
from .routes_mutations import dispatch_delete, dispatch_patch, dispatch_post, dispatch_put


def create_handler(kb: KnowledgeBase, web_dir: Path = FRONTEND_DIST_DIR, export_dir: Path = EXPORT_DIR):
    """Build a request handler class bound to a KnowledgeBase instance."""

    class KBRequestHandler(KBHandlerBase):
        pass

    KBRequestHandler.web_dir = web_dir

    def do_GET(self: KBRequestHandler) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if not path.startswith("/api/"):
            self.serve_static("index.html" if path in ("", "/") else path)
            return
        if not self.enforce_localhost_origin():
            return
        qs = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
        try:
            dispatch_get(self, kb, path, qs)
        except Exception as exc:
            self.handle_error(exc)

    def do_POST(self: KBRequestHandler) -> None:
        if not self.enforce_localhost_origin():
            return
        parsed = urllib.parse.urlparse(self.path)
        try:
            dispatch_post(self, kb, export_dir, parsed.path, self.read_json_body())
        except Exception as exc:
            self.handle_error(exc)

    def do_PUT(self: KBRequestHandler) -> None:
        if not self.enforce_localhost_origin():
            return
        parsed = urllib.parse.urlparse(self.path)
        try:
            dispatch_put(self, kb, parsed.path, self.read_json_body())
        except Exception as exc:
            self.handle_error(exc)

    def do_PATCH(self: KBRequestHandler) -> None:
        if not self.enforce_localhost_origin():
            return
        parsed = urllib.parse.urlparse(self.path)
        try:
            dispatch_patch(self, kb, parsed.path, self.read_json_body())
        except Exception as exc:
            self.handle_error(exc)

    def do_DELETE(self: KBRequestHandler) -> None:
        if not self.enforce_localhost_origin():
            return
        parsed = urllib.parse.urlparse(self.path)
        try:
            dispatch_delete(self, kb, parsed.path)
        except Exception as exc:
            self.handle_error(exc)

    KBRequestHandler.do_GET = do_GET  # type: ignore[method-assign]
    KBRequestHandler.do_POST = do_POST  # type: ignore[method-assign]
    KBRequestHandler.do_PUT = do_PUT  # type: ignore[method-assign]
    KBRequestHandler.do_PATCH = do_PATCH  # type: ignore[method-assign]
    KBRequestHandler.do_DELETE = do_DELETE  # type: ignore[method-assign]
    return KBRequestHandler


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
