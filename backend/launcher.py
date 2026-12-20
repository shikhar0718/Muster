"""Silent background Windows launcher and standalone Chromium/Edge app opener."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

from .config import DEFAULT_DB_PATH, ROOT_DIR


def resolve_pythonw_executable(python_exe: str | Path | None = None) -> Path:
    """Return pythonw.exe alongside the current interpreter on Windows when available."""
    base = Path(python_exe) if python_exe else Path(sys.executable)
    if sys.platform.startswith("win"):
        candidate = base.with_name("pythonw.exe")
        if candidate.is_file():
            return candidate
    return base


def is_server_listening(host: str, port: int, timeout: float = 0.4) -> bool:
    """Return True if a TCP listener is accepting connections on host:port."""
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def is_muster_server_ready(base_url: str, timeout: float = 0.8) -> bool:
    """Probe GET /api/subjects to confirm the Muster HTTP server is ready."""
    try:
        req = urllib.request.Request(f"{base_url.rstrip('/')}/api/subjects", method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status != 200:
                return False
            data = json.loads(resp.read().decode("utf-8"))
            return isinstance(data, dict) and "subjects" in data
    except (OSError, urllib.error.URLError, ValueError):
        return False


def wait_for_server_ready(base_url: str, timeout_s: float = 10.0) -> bool:
    """Poll until the Muster HTTP server answers healthy or timeout expires."""
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        if is_muster_server_ready(base_url):
            return True
        time.sleep(0.15)
    return is_muster_server_ready(base_url)


def find_chromium_app_browser() -> Path | None:
    """Locate Chrome or Microsoft Edge for standalone `--app=` window mode."""
    if sys.platform.startswith("win"):
        env_dirs = [
            os.environ.get("LOCALAPPDATA", ""),
            os.environ.get("PROGRAMFILES", ""),
            os.environ.get("PROGRAMFILES(X86)", ""),
        ]
        rel_candidates = (
            r"Google\Chrome\Application\chrome.exe",
            r"Microsoft\Edge\Application\msedge.exe",
        )
        for root in env_dirs:
            if not root:
                continue
            for rel in rel_candidates:
                cand = Path(root) / rel
                if cand.is_file():
                    return cand

    for exe_name in ("msedge.exe", "chrome.exe", "google-chrome", "chromium", "microsoft-edge"):
        located = shutil.which(exe_name)
        if located:
            return Path(located)
    return None


def build_browser_app_command(browser_exe: Path | None, url: str) -> list[str] | None:
    """Build Chromium/Edge `--app=<url>` command if a compatible browser is installed."""
    if browser_exe is None:
        return None
    return [str(browser_exe), f"--app={url}"]


def _detached_creation_flags() -> int:
    if not sys.platform.startswith("win"):
        return 0
    return (
        getattr(subprocess, "CREATE_NO_WINDOW", 0)
        | getattr(subprocess, "DETACHED_PROCESS", 0)
        | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
    )


def ensure_background_server(
    *,
    host: str = "127.0.0.1",
    port: int = 8000,
    db_path: str | Path | None = None,
    repo_root: Path = ROOT_DIR,
    wait_timeout_s: float = 10.0,
) -> bool:
    """Ensure `server.py` is running in the background; return True if newly spawned."""
    base_url = f"http://{host}:{port}"
    if is_server_listening(host, port):
        wait_for_server_ready(base_url, timeout_s=min(wait_timeout_s, 3.0))
        return False

    log_dir = Path(db_path).resolve().parent if db_path else DEFAULT_DB_PATH.parent
    log_dir.mkdir(parents=True, exist_ok=True)
    log_path = log_dir / "server.log"
    if log_path.exists() and log_path.stat().st_size > 1_048_576:
        log_path.write_text("", encoding="utf-8")

    cmd = [
        str(resolve_pythonw_executable()),
        str(repo_root / "server.py"),
        "--host",
        host,
        "--port",
        str(port),
    ]
    if db_path is not None:
        cmd.extend(["--db", str(db_path)])

    with open(log_path, "a", encoding="utf-8") as log_file:
        proc = subprocess.Popen(
            cmd,
            cwd=str(repo_root),
            stdin=subprocess.DEVNULL,
            stdout=log_file,
            stderr=subprocess.STDOUT,
            creationflags=_detached_creation_flags(),
            close_fds=True,
        )
    (log_dir / "server.pid").write_text(str(proc.pid), encoding="utf-8")

    if not wait_for_server_ready(base_url, timeout_s=wait_timeout_s):
        raise RuntimeError(
            f"Muster server failed to start on {base_url}. Check {log_path} for details."
        )
    return True


def open_app_window(url: str) -> None:
    """Open Chrome or Edge in standalone `--app=` mode, falling back to default browser."""
    browser = find_chromium_app_browser()
    cmd = build_browser_app_command(browser, url)
    if cmd:
        flags = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0) if sys.platform.startswith("win") else 0
        subprocess.Popen(
            cmd,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=flags,
            close_fds=True,
        )
        return
    webbrowser.open(url)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Silently launch Muster background server & app window.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--db", default=None)
    parser.add_argument(
        "--server-only",
        action="store_true",
        help="Ensure the background server is running without opening a window.",
    )
    args = parser.parse_args(argv)

    ensure_background_server(host=args.host, port=args.port, db_path=args.db)
    if not args.server_only:
        open_app_window(f"http://{args.host}:{args.port}")
    return 0
