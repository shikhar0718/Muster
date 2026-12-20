"""CLI argument parser definitions."""

from __future__ import annotations

import argparse

from .commands import (
    cmd_add_concept,
    cmd_attach_md,
    cmd_day,
    cmd_export,
    cmd_log,
    cmd_search,
    cmd_seed,
    cmd_serve,
    cmd_show,
    cmd_study,
    cmd_topics,
)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="My Knowledge Base CLI & Web Server")
    parser.add_argument("--db", default=None, help="Optional path to SQLite database file")
    sub = parser.add_subparsers(dest="command", required=True)

    p_serve = sub.add_parser("serve", help="Start the local Knowledge Base web UI")
    p_serve.add_argument("--host", default="127.0.0.1")
    p_serve.add_argument("--port", type=int, default=8000)
    p_serve.add_argument("--open", action="store_true", help="Open web browser automatically")
    p_serve.set_defaults(func=cmd_serve)

    p_log = sub.add_parser("log", help="Register what you learned on a day")
    p_log.add_argument("--date", default=None, help="Date YYYY-MM-DD (default: today)")
    p_log.add_argument("--subject", default=None, help="Subject name")
    p_log.add_argument("--topic", default=None, help="Topic name")
    p_log.add_argument("--title", default=None, help="Short headline of what was learned")
    p_log.add_argument("--notes", default=None, help="Detailed learning notes")
    p_log.add_argument("--concepts-summary", default="", help="Quick summary of concepts covered")
    p_log.add_argument("--concept", action="append", help="Add concept as 'Title: Explanation' (repeatable)")
    p_log.add_argument("--minutes", type=int, default=None, help="Time spent in minutes")
    p_log.set_defaults(func=cmd_log)

    p_day = sub.add_parser("day", help="View everything learned on a particular day")
    p_day.add_argument("date", nargs="?", default=None, help="Date YYYY-MM-DD (default: today)")
    p_day.set_defaults(func=cmd_day)

    p_search = sub.add_parser("search", help="Search topics by name")
    p_search.add_argument("query", help="Search term")
    p_search.add_argument("--subject", default=None, help="Filter by subject name")
    p_search.add_argument("--content", action="store_true", help="Also match tags, notes, and concepts")
    p_search.set_defaults(func=cmd_search)

    p_topics = sub.add_parser("topics", help="List all topics")
    p_topics.add_argument("--subject", default=None, help="Filter by subject name")
    p_topics.set_defaults(func=cmd_topics)

    p_show = sub.add_parser("show", help="Show everything related to a topic")
    p_show.add_argument("topic", help="Topic ID or name")
    p_show.set_defaults(func=cmd_show)

    p_concept = sub.add_parser("add-concept", help="Add a concept under a topic")
    p_concept.add_argument("--topic", required=True, help="Topic ID or exact name")
    p_concept.add_argument("--title", required=True, help="Concept title")
    p_concept.add_argument("--explanation", default="", help="Concept explanation")
    p_concept.add_argument("--example", default="", help="Code or concrete example")
    p_concept.add_argument("--mastery", choices=("learning", "familiar", "mastered"), default="learning")
    p_concept.add_argument("--md-file", default=None, help="Path to an existing .md file to attach")
    p_concept.add_argument("--create-md", action="store_true", help="Create a starter .md file in notes/")
    p_concept.set_defaults(func=cmd_add_concept)

    p_attach = sub.add_parser("attach-md", help="Attach or create a live .md study file for a concept or topic")
    p_attach.add_argument("--concept", default=None, help="Concept ID or exact title")
    p_attach.add_argument("--topic", default=None, help="Topic ID or exact name")
    p_attach.add_argument("--file", default=None, help="Existing .md file to import into notes/")
    p_attach.add_argument("--name", default=None, help="Optional target filename inside notes/")
    p_attach.set_defaults(func=cmd_attach_md)

    p_study = sub.add_parser("study", help="Display the Markdown study note and file path for a concept or topic")
    p_study.add_argument("target", help="Concept or topic name (or ID with --kind)")
    p_study.add_argument("--kind", choices=("auto", "concept", "topic"), default="auto")
    p_study.set_defaults(func=cmd_study)

    p_export = sub.add_parser("export", help="Export knowledge base to Markdown or JSON")
    p_export.add_argument("--format", choices=("md", "json"), default="md")
    p_export.add_argument("--out", default=None, help="Output directory")
    p_export.set_defaults(func=cmd_export)

    p_seed = sub.add_parser("seed", help="Populate sample subjects, topics, and logs into an empty DB")
    p_seed.set_defaults(func=cmd_seed)

    return parser
