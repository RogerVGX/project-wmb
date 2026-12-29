# AGENTS.md — Project WMB

- Stack: Electron + TypeScript + React + Vite + SQLite (FTS5).
- Target: Windows (x64), local-first, offline-ready.
- Core use case: Live projection (Holyrics-style) with multi-monitor support, preview/live controls, keyboard shortcuts, reading mode, history, bookmarks, and bilingual/multi-language support.
- Data: Keep compatibility with `fixtures/sermon.json` (`id`, `titulo`, `parrafos`). Design schema for bilingual/parallel paragraphs without breaking single-language JSON import.
- Scope guard: Do NOT block desktop MVP builds on live Angular/Playwright scraping. Keep ingestion/import modular and isolated.
- Verification: Run typecheck/build/tests after each slice and report concrete outputs.
