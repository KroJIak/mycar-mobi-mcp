# Repository rules

- Work on `dev`; `main` receives merged, verified changes.
- Before every commit run `npm run check` (typecheck, tests, build).
- `docs/site/` documents MyCar.Mobi only: no MCP, agent or skill mentions, no real account data (uid, e-mail, tokens, plates, VIN). Examples stay synthetic.
- Never commit `session.json`, `backups/`, `.env` or any real account dump.
- Tests use the in-memory `FakeApi` and temp directories; no network in tests.
- Keep tool names, README tool tables and `.agents/skills/mycar/SKILL.md` in sync when adding or renaming tools.
- Russian README lives in `docs/README.ru.md` and mirrors `README.md`.
