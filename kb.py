"""Command-line entrypoint for My Knowledge Base (`python kb.py`)."""

from __future__ import annotations

import sys

from backend import KnowledgeBase, KnowledgeBaseError
from backend.cli import build_parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    kb = KnowledgeBase(db_path=args.db)
    try:
        return args.func(args, kb)
    except KnowledgeBaseError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
