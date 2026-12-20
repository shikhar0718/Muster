# My Knowledge Base

A personal, offline-first knowledge base for organizing **Subjects → Topics → Concepts & Resources** and registering **Daily Learning Logs** with instant **topic search** and **date-based review**.

## Quick Start

### Option 1: Launch the Web App (Recommended)

First build the React/TypeScript frontend (one-time setup after cloning):

```powershell
cd frontend
npm install
npm run build
cd ..
```

Then run from this directory:

```powershell
python server.py --open
```

Or double-click [muster_app.pyw](muster_app.pyw) (silent `pythonw.exe` launcher with standalone Chrome/Edge `--app=` window mode), run `scripts\install_windows_app.ps1` to install a branded **Muster** Start Menu shortcut + silent Windows login server startup, or double-click `start.bat` to view console logs at `http://127.0.0.1:8000` (data saved in `data/knowledge_base.db`).

> **Tip:** On first launch with an empty database, click **Load Sample Data** on the Dashboard if you want to preview example subjects, topics, concepts, and daily logs.

### Option 2: Use the CLI (`kb.py`)

```powershell
# Start the web UI
python kb.py serve --open

# Log what you learned today (auto-creates subject/topic if needed)
python kb.py log --subject "Computer Science" --topic "Graph Algorithms" --title "Implemented BFS shortest path" --minutes 35 --concept "BFS Queue:Tracks frontier level by level for unweighted shortest path"

# View everything you learned on a particular day (defaults to today)
python kb.py day
python kb.py day 2026-12-19

# Search topics by name
python kb.py search "graph"
python kb.py search "dijkstra" --content

# Inspect everything related to a topic (concepts, notes, resources, related topics, log history)
python kb.py show "Graph Algorithms"

# Attach or create a live .md study file for any concept or topic (stored in notes/)
python kb.py attach-md --concept "Gossip Protocol" --file path/to/gossip.md
python kb.py study "Gossip Protocol"

# Export all knowledge to Markdown files or JSON
python kb.py export --format md
python kb.py export --format json
```

## Features

- **Subjects → Topics → Concepts**: Organize concepts under subjects and topics, track mastery (`learning`, `familiar`, `mastered`), attach code examples, and keep Markdown topic notes.
- **Live Markdown Study Files (`notes/`)**: Attach, upload, or author a dedicated `.md` file for any concept (e.g., `HLD → Cluster Communication → Gossip Protocol`) or topic. Open and study it in the distraction-free **Study Mode** reader (with Table of Contents, tables, checklists, and live split editor), or edit the `.md` file directly on disk in VS Code/Obsidian with automatic sync.
- **Everything Related to a Topic**: Each topic page brings together its Concepts, Markdown Notes, Related Resources (articles, books, docs, videos, code), cross-linked Related Topics, and complete Daily Learning History.
- **Daily Learning Registration**: Log what you learn each day (including inline creation of subjects, topics, and structured concepts).
- **View Any Day**: Use the interactive calendar or date picker in **Daily Journal** (or `python kb.py day YYYY-MM-DD`) to review everything learned on a particular day.
- **Topic Name Search**: Instant search bar (`/` shortcut) and dedicated **Search Topics** view that ranks exact and prefix topic-name matches first, with optional content search across concepts and notes.
- **Modern React + TypeScript + Tailwind UI (`frontend/`)**: Built with React, TSX, Vite, Tailwind CSS, MUI X `DateCalendar`, Lucide icons, and GitHub-Flavored Markdown (`react-markdown` + `remark-gfm`). `server.py` serves the compiled bundle from `frontend/dist/`.

## Frontend Development (React + Vite)

To customize or extend the React components/templates with hot reload:

```powershell
# Terminal 1: Python backend API
python server.py

# Terminal 2: Vite React dev server (http://127.0.0.1:5173)
cd frontend
npm run dev

# Rebuild production bundle served at http://127.0.0.1:8000
npm run build
```

## Running Tests

```powershell
python -m unittest discover -s tests -v
```
