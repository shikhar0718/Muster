"""Command-line interface for My Knowledge Base."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from kb_core import KnowledgeBase, KnowledgeBaseError, today_str
from server import EXPORT_DIR, run_server


def _print_day_overview(overview: dict) -> None:
    s = overview["summary"]
    print(f"=== Learning Log for {overview['date']} ===")
    print(
        f"Entries: {s['entry_count']} | Topics: {s['topic_count']} | "
        f"Subjects: {s['subject_count']} | Concepts added: {s['concept_count']} | "
        f"Time: {s['total_minutes']} min"
    )
    if not overview["logs"] and not overview["standalone_concepts"]:
        print("No learning entries recorded for this day.")
        return

    for idx, log in enumerate(overview["logs"], start=1):
        mins = f" ({log['duration_minutes']} min)" if log["duration_minutes"] is not None else ""
        print(f"\n[{idx}] [{log['subject_name']}] {log['topic_name']} — {log['title']}{mins}")
        if log["notes"]:
            print(f"    Notes: {log['notes']}")
        if log["concepts_summary"]:
            print(f"    Concepts summary: {log['concepts_summary']}")
        for c in log.get("linked_concepts", []):
            expl = f": {c['explanation']}" if c["explanation"] else ""
            print(f"    + Concept [{c['mastery']}]: {c['title']}{expl}")

    if overview["standalone_concepts"]:
        print("\nStandalone concepts added on this day:")
        for c in overview["standalone_concepts"]:
            print(f"  - [{c['subject_name']} / {c['topic_name']}] {c['title']} ({c['mastery']})")


def _cmd_serve(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    run_server(host=args.host, port=args.port, db_path=kb.db_path, open_browser=args.open)
    return 0


def _cmd_log(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    learned_date = args.date or today_str()
    subject = args.subject
    topic = args.topic
    title = args.title
    notes = args.notes or ""

    if not subject:
        subject = input("Subject: ").strip()
    if not topic:
        topic = input("Topic: ").strip()
    if not title:
        title = input("What did you learn today? (headline): ").strip()
    if args.notes is None and sys.stdin.isatty():
        notes = input("Detailed notes (optional): ").strip()

    new_concepts = []
    for raw in args.concept or []:
        if ":" in raw:
            c_title, c_expl = raw.split(":", 1)
        else:
            c_title, c_expl = raw, ""
        new_concepts.append({"title": c_title.strip(), "explanation": c_expl.strip()})

    created = kb.create_daily_log(
        learned_date=learned_date,
        subject_name=subject,
        topic_name=topic,
        title=title,
        notes=notes,
        concepts_summary=args.concepts_summary or "",
        duration_minutes=args.minutes,
        new_concepts=new_concepts,
    )
    print(
        f"Logged #{created['id']} on {created['learned_date']} -> "
        f"[{created['subject_name']}] {created['topic_name']}: {created['title']}"
    )
    return 0


def _cmd_day(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    overview = kb.get_day_overview(args.date or today_str())
    _print_day_overview(overview)
    return 0


def _cmd_search(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    subject_id = None
    if args.subject:
        matches = [s for s in kb.list_subjects() if s["name"].lower() == args.subject.strip().lower()]
        if not matches:
            print(f"No subject named '{args.subject}'.")
            return 1
        subject_id = matches[0]["id"]

    topics = kb.search_topics(args.query, subject_id=subject_id, include_content=args.content)
    if not topics:
        print(f"No topics matched '{args.query}'.")
        return 0

    print(f"Found {len(topics)} topic(s) matching '{args.query}':")
    for t in topics:
        last = t["last_learned_date"] or "never"
        print(
            f"  #{t['id']} [{t['subject_name']}] {t['name']} "
            f"({t['concept_count']} concepts, {t['log_count']} logs, last: {last})"
        )
        if t["summary"]:
            print(f"      {t['summary']}")
    return 0


def _cmd_topics(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    subject_id = None
    if args.subject:
        matches = [s for s in kb.list_subjects() if s["name"].lower() == args.subject.strip().lower()]
        if not matches:
            print(f"No subject named '{args.subject}'.")
            return 1
        subject_id = matches[0]["id"]

    topics = kb.list_topics(subject_id=subject_id)
    if not topics:
        print("No topics found.")
        return 0
    for t in topics:
        tags = f" [{t['tags']}]" if t["tags"] else ""
        print(
            f"#{t['id']} [{t['subject_name']}] {t['name']}{tags} "
            f"— {t['concept_count']} concepts, {t['resource_count']} resources, {t['log_count']} logs"
        )
    return 0


def _cmd_show(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    target = args.topic.strip()
    topic = None
    if target.isdigit():
        topic = kb.get_topic(int(target))
    else:
        topic = kb.find_topic_by_name(target)
        if topic is None:
            matches = kb.search_topics(target)
            if len(matches) == 1:
                topic = kb.get_topic(matches[0]["id"])
            elif len(matches) > 1:
                print(f"Multiple topics match '{target}':")
                for m in matches:
                    print(f"  #{m['id']} [{m['subject_name']}] {m['name']}")
                return 1
    if topic is None:
        print(f"Topic '{target}' not found.")
        return 1

    print(f"=== [{topic['subject_name']}] {topic['name']} (#{topic['id']}) ===")
    if topic["summary"]:
        print(f"Summary: {topic['summary']}")
    if topic["tags"]:
        print(f"Tags: {topic['tags']}")
    if topic["notes"]:
        print(f"\nNotes:\n{topic['notes']}")

    print(f"\nConcepts ({len(topic['concepts'])}):")
    for c in topic["concepts"]:
        md_tag = f" [md: {c['note_file']}]" if c.get("note_file") else ""
        print(f"  - {c['title']} [{c['mastery']}]{md_tag}")
        if c["explanation"]:
            print(f"    {c['explanation']}")
        if c["example"]:
            print(f"    Example: {c['example']}")

    print(f"\nResources ({len(topic['resources'])}):")
    for r in topic["resources"]:
        url = f" -> {r['url']}" if r["url"] else ""
        print(f"  - [{r['kind']}] {r['title']}{url}")

    print(f"\nRelated Topics ({len(topic['related_topics'])}):")
    for rt in topic["related_topics"]:
        note = f" ({rt['relation_note']})" if rt["relation_note"] else ""
        print(f"  - [{rt['subject_name']}] {rt['name']}{note}")

    print(f"\nLearning History ({len(topic['logs'])}):")
    for log in topic["logs"]:
        print(f"  - {log['learned_date']}: {log['title']}")
    return 0


def _cmd_add_concept(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    topic = kb.get_topic(int(args.topic)) if args.topic.isdigit() else kb.find_topic_by_name(args.topic)
    if topic is None:
        print(f"Topic '{args.topic}' not found.")
        return 1
    md_content = ""
    md_filename = None
    if args.md_file:
        src = Path(args.md_file)
        if not src.is_file():
            print(f"Markdown file not found: {src}", file=sys.stderr)
            return 1
        md_content = src.read_text(encoding="utf-8")
        md_filename = src.name
    created = kb.add_concept(
        topic_id=topic["id"],
        title=args.title,
        explanation=args.explanation or "",
        example=args.example or "",
        mastery=args.mastery,
        study_markdown=md_content,
        create_note_file=bool(args.create_md or args.md_file),
        note_filename=md_filename,
    )
    print(f"Added concept #{created['id']} '{created['title']}' to [{topic['subject_name']}] {topic['name']}.")
    if created.get("abs_note_path"):
        print(f"Markdown file: {created['abs_note_path']}")
    return 0


def _cmd_attach_md(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    if bool(args.concept) == bool(args.topic):
        print("Specify exactly one of --concept or --topic.", file=sys.stderr)
        return 1

    content = ""
    filename = None
    if args.file:
        src = Path(args.file)
        if not src.is_file():
            print(f"File not found: {src}", file=sys.stderr)
            return 1
        content = src.read_text(encoding="utf-8")
        filename = args.name or src.name
    elif args.name:
        filename = args.name

    if args.concept:
        c = kb.get_concept(int(args.concept)) if args.concept.isdigit() else kb.find_concept_by_title(args.concept)
        if c is None:
            print(f"Concept '{args.concept}' not found.", file=sys.stderr)
            return 1
        if not args.file:
            existing = kb.get_concept_markdown(c["id"])
            content = existing["content"] or kb._default_concept_template(c["title"], c.get("explanation", ""))
        saved = kb.save_concept_markdown(c["id"], content, filename=filename)
        print(f"Attached Markdown file to concept '{saved['title']}': {saved['abs_path']}")
        return 0

    t = kb.get_topic(int(args.topic)) if args.topic.isdigit() else kb.find_topic_by_name(args.topic)
    if t is None:
        print(f"Topic '{args.topic}' not found.", file=sys.stderr)
        return 1
    if not args.file:
        existing = kb.get_topic_markdown(t["id"])
        content = existing["content"] or f"# {t['name']}\n\n"
    saved = kb.save_topic_markdown(t["id"], content, filename=filename)
    print(f"Attached Markdown file to topic '{saved['title']}': {saved['abs_path']}")
    return 0


def _cmd_study(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    target = args.target.strip()
    doc = None
    if args.kind == "concept":
        c = kb.get_concept(int(target)) if target.isdigit() else kb.find_concept_by_title(target)
        if c:
            doc = kb.get_concept_markdown(c["id"])
    elif args.kind == "topic":
        t = kb.get_topic(int(target)) if target.isdigit() else kb.find_topic_by_name(target)
        if t:
            doc = kb.get_topic_markdown(t["id"])
    else:
        c = kb.find_concept_by_title(target)
        if c:
            doc = kb.get_concept_markdown(c["id"])
        else:
            t = kb.find_topic_by_name(target)
            if t:
                doc = kb.get_topic_markdown(t["id"])

    if doc is None:
        print(f"Could not find concept or topic '{target}'.", file=sys.stderr)
        return 1

    print(f"=== {doc['subject_name']} / {doc.get('topic_name', doc['title'])} — {doc['title']} ===")
    if doc["abs_path"]:
        print(f"File: {doc['abs_path']}")
    print()
    print(doc["content"] or "(No markdown content yet)")
    return 0


def _cmd_export(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    out_dir = Path(args.out) if args.out else EXPORT_DIR
    if args.format == "json":
        out_dir.mkdir(parents=True, exist_ok=True)
        out_file = out_dir / "knowledge_base_export.json"
        out_file.write_text(json.dumps(kb.export_json(), ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Exported JSON to {out_file}")
    else:
        res = kb.export_markdown(out_dir)
        print(f"Exported {res['topic_files']} topic files and {res['daily_files']} daily logs to {res['output_dir']}")
    return 0


def _cmd_seed(args: argparse.Namespace, kb: KnowledgeBase) -> int:
    res = kb.seed_sample_data()
    print(f"Seeded sample data: {res['subjects']} subjects, {res['topics']} topics.")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="My Knowledge Base CLI & Web Server")
    parser.add_argument("--db", default=None, help="Optional path to SQLite database file")
    sub = parser.add_subparsers(dest="command", required=True)

    p_serve = sub.add_parser("serve", help="Start the local Knowledge Base web UI")
    p_serve.add_argument("--host", default="127.0.0.1")
    p_serve.add_argument("--port", type=int, default=8000)
    p_serve.add_argument("--open", action="store_true", help="Open web browser automatically")
    p_serve.set_defaults(func=_cmd_serve)

    p_log = sub.add_parser("log", help="Register what you learned on a day")
    p_log.add_argument("--date", default=None, help="Date YYYY-MM-DD (default: today)")
    p_log.add_argument("--subject", default=None, help="Subject name")
    p_log.add_argument("--topic", default=None, help="Topic name")
    p_log.add_argument("--title", default=None, help="Short headline of what was learned")
    p_log.add_argument("--notes", default=None, help="Detailed learning notes")
    p_log.add_argument("--concepts-summary", default="", help="Quick summary of concepts covered")
    p_log.add_argument("--concept", action="append", help="Add concept as 'Title: Explanation' (repeatable)")
    p_log.add_argument("--minutes", type=int, default=None, help="Time spent in minutes")
    p_log.set_defaults(func=_cmd_log)

    p_day = sub.add_parser("day", help="View everything learned on a particular day")
    p_day.add_argument("date", nargs="?", default=None, help="Date YYYY-MM-DD (default: today)")
    p_day.set_defaults(func=_cmd_day)

    p_search = sub.add_parser("search", help="Search topics by name")
    p_search.add_argument("query", help="Search term")
    p_search.add_argument("--subject", default=None, help="Filter by subject name")
    p_search.add_argument("--content", action="store_true", help="Also match tags, notes, and concepts")
    p_search.set_defaults(func=_cmd_search)

    p_topics = sub.add_parser("topics", help="List all topics")
    p_topics.add_argument("--subject", default=None, help="Filter by subject name")
    p_topics.set_defaults(func=_cmd_topics)

    p_show = sub.add_parser("show", help="Show everything related to a topic")
    p_show.add_argument("topic", help="Topic ID or name")
    p_show.set_defaults(func=_cmd_show)

    p_concept = sub.add_parser("add-concept", help="Add a concept under a topic")
    p_concept.add_argument("--topic", required=True, help="Topic ID or exact name")
    p_concept.add_argument("--title", required=True, help="Concept title")
    p_concept.add_argument("--explanation", default="", help="Concept explanation")
    p_concept.add_argument("--example", default="", help="Code or concrete example")
    p_concept.add_argument("--mastery", choices=("learning", "familiar", "mastered"), default="learning")
    p_concept.add_argument("--md-file", default=None, help="Path to an existing .md file to attach")
    p_concept.add_argument("--create-md", action="store_true", help="Create a starter .md file in notes/")
    p_concept.set_defaults(func=_cmd_add_concept)

    p_attach = sub.add_parser("attach-md", help="Attach or create a live .md study file for a concept or topic")
    p_attach.add_argument("--concept", default=None, help="Concept ID or exact title")
    p_attach.add_argument("--topic", default=None, help="Topic ID or exact name")
    p_attach.add_argument("--file", default=None, help="Existing .md file to import into notes/")
    p_attach.add_argument("--name", default=None, help="Optional target filename inside notes/")
    p_attach.set_defaults(func=_cmd_attach_md)

    p_study = sub.add_parser("study", help="Display the Markdown study note and file path for a concept or topic")
    p_study.add_argument("target", help="Concept or topic name (or ID with --kind)")
    p_study.add_argument("--kind", choices=("auto", "concept", "topic"), default="auto")
    p_study.set_defaults(func=_cmd_study)

    p_export = sub.add_parser("export", help="Export knowledge base to Markdown or JSON")
    p_export.add_argument("--format", choices=("md", "json"), default="md")
    p_export.add_argument("--out", default=None, help="Output directory")
    p_export.set_defaults(func=_cmd_export)

    p_seed = sub.add_parser("seed", help="Populate sample subjects, topics, and logs into an empty DB")
    p_seed.set_defaults(func=_cmd_seed)

    return parser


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
