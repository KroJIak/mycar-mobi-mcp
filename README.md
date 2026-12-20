<div align="right">
  <strong>English</strong> | <a href="./docs/README.ru.md"><strong>Русский</strong></a>
</div>

<p align="center">
  <img src="./docs/assets/banner.svg" alt="mycar-mobi-mcp — local MCP server for MyCar.Mobi" width="100%">
</p>

<p align="center">
  <img alt="Node.js 20+" src="https://img.shields.io/badge/node-%E2%89%A520-111111?style=flat-square&logo=nodedotjs&logoColor=white">
  <img alt="MCP stdio" src="https://img.shields.io/badge/MCP-stdio-ff8a4c?style=flat-square">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="No external server" src="https://img.shields.io/badge/hosted%20services-none-4ade80?style=flat-square">
  <img alt="License MIT" src="https://img.shields.io/badge/license-MIT-111111?style=flat-square">
</p>

<p align="center">
  <a href="#what-it-is">What it is</a> •
  <a href="#quick-start">Quick start</a> •
  <a href="#sign-in">Sign in</a> •
  <a href="#tools">Tools</a> •
  <a href="#how-it-works">How it works</a> •
  <a href="#safety">Safety</a> •
  <a href="#skill-and-docs">Skill &amp; docs</a> •
  <a href="#development">Development</a>
</p>

<table>
  <tr>
    <td align="center"><strong>41</strong><br>MCP tools</td>
    <td align="center"><strong>3</strong><br>sign-in methods</td>
    <td align="center"><strong>0</strong><br>hosted services</td>
    <td align="center"><strong>0600</strong><br>local session file</td>
    <td align="center"><strong>13</strong><br>API docs chapters</td>
  </tr>
</table>

## What it is

A local [Model Context Protocol](https://modelcontextprotocol.io/) server for a personal [MyCar.Mobi](https://app.mycar.mobi/) account — the Russian car-expense tracker. It lets an AI agent list and create cars, log fuel and service, track odometer and reminders, manage parts, stock and notes, without leaving the chat.

The server runs as a child process of the MCP client over stdio. It talks directly to `mycar.mobi/db/get.php` and `set.php` with the account `uid` saved locally. There is no backend to deploy, no OAuth proxy, no telemetry.

> [!IMPORTANT]
> MyCar.Mobi has no official public API. This project is unofficial, intended for personal use, and can break if the site changes. It never sends your data anywhere except MyCar.Mobi itself.

## Quick start

```bash
git clone git@github.com:KroJIak/mycar-mobi-mcp.git
cd mycar-mobi-mcp
npm install
npm run build
node dist/cli.js login        # opens a browser window, waits for sign-in
```

Optionally expose the CLI globally:

```bash
npm link                      # now `mycar-mobi-mcp` is on PATH
mycar-mobi-mcp login
mycar-mobi-mcp status
```

### Connect the client

**OpenCode** (`opencode.json`):

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "mycar": {
      "type": "local",
      "command": ["node", "/absolute/path/to/mycar-mobi-mcp/dist/cli.js"],
      "enabled": true
    }
  }
}
```

**Claude Desktop, Cursor, and other `mcpServers` clients:**

```json
{
  "mcpServers": {
    "mycar": {
      "command": "node",
      "args": ["/absolute/path/to/mycar-mobi-mcp/dist/cli.js"]
    }
  }
}
```

If you ran `npm link`, use `"command": "mycar-mobi-mcp"` with no arguments instead.

### Environment

| Variable | Default | Purpose |
|---|---|---|
| `MYCAR_CONFIG_DIR` | `$XDG_CONFIG_HOME/mycar-mobi-mcp` or `~/.config/mycar-mobi-mcp` (`%APPDATA%\mycar-mobi-mcp` on Windows) | `session.json` and `backups/` |
| `MYCAR_CHROME_PATH` | auto-detected Chrome/Chromium (Chrome, Chromium and Edge on macOS/Windows) | Browser used by `mycar_auth_login` |
| `MYCAR_CHROME_PROFILE_DIR` | `chrome-profile/` inside the config dir | Dedicated persistent Chrome profile used for browser sign-in |
| `MYCAR_API_BASE` | `https://mycar.mobi/db` | Override the data API base URL |
| `MYCAR_APP_URL` | `https://app.mycar.mobi/` | Override the sign-in page URL |

## Sign in

No credentials are stored — only the Firebase `uid` and a small profile summary in `session.json` with mode `0600`.

- **Ask the agent.** Say “войди в аккаунт” or call `mycar_auth_login`. It starts a regular Chrome window with its own persistent profile (stored in `chrome-profile/` in the config dir) and attaches over the DevTools protocol — not a Playwright-launched browser, so Google does not reject it as automated. Sign in on `app.mycar.mobi` with Google, Yandex, e-mail/password or QR. The tool reads the `uid` from the page (only after the browser is back on the MyCar.Mobi origin), verifies it against the server and closes the browser. The profile is reused, so an existing site session signs in immediately. The tool waits 55 s so it returns before the 60 s MCP client timeout; for a longer window use the CLI.
- **Terminal.** `mycar-mobi-mcp login` does the same and waits up to 5 minutes. `mycar-mobi-mcp login --uid <uid>` saves an existing Firebase `uid` without opening a browser.
- **When the session is missing**, every data tool returns `NOT_AUTHENTICATED` with a hint, and the bundled skill tells the agent to offer `mycar_auth_login`.
- **Sign out.** `mycar_auth_logout` or `mycar-mobi-mcp logout` removes the local session; remote data is untouched.

`mycar_auth_status` checks the local file without network access; `mycar_auth_me` fetches the profile from the server.

## Tools

All tools return JSON text. Failures return `isError: true` with a stable code (`NOT_AUTHENTICATED`, `VALIDATION_ERROR`, `NOT_FOUND`, `CONFLICT`, `API_ERROR`). `carId` is optional for tools that accept it whenever the active car is unambiguous; `mycar_car_select`, `mycar_car_archive` and `mycar_car_delete` require it.

### Auth and sync

| Tool | What it does |
|---|---|
| `mycar_auth_status` | Local session status, no network |
| `mycar_auth_login` | Browser sign-in (default), `credentials`, or `uid` |
| `mycar_auth_me` | Server profile, cars count, sanitized settings |
| `mycar_auth_logout` | Remove the local session |
| `mycar_sync` | Fresh read: server timestamp and entity counts |

### Cars

| Tool | What it does |
|---|---|
| `mycar_cars_list` | Cars with computed odometer, event/reminder counts, active flag |
| `mycar_car_get` | Full car card, events and reminders |
| `mycar_car_select` | Choose the default car for calls without `carId` |
| `mycar_car_create` | Create a car (`mark` is the only required field) |
| `mycar_car_update` | Patch car fields; a higher `probeg`/`hours` records an odometer event |
| `mycar_car_archive` | Archive or restore a car |
| `mycar_car_delete` | Irreversible; needs `confirm: true`, writes a backup first |

### Events

| Tool | What it does |
|---|---|
| `mycar_events_list` | Newest-first list with type filter and pagination |
| `mycar_event_get` | One event by id |
| `mycar_event_add` | Generic add: `probeg`, `fuel`, `oil`, `service`, `other`, `tank` |
| `mycar_fuel_add` | Fuel shortcut: `probeg` plus any two of `volume`, `price`, `wallet`; `full` |
| `mycar_service_add` | Service shortcut with `detailes[]`; wallet sums lines if omitted; entries with `f`/`d` create or consume details |
| `mycar_other_add` | Expense or income (`profit: true`) |
| `mycar_probeg_add` | Standalone odometer reading |
| `mycar_event_update` | Partial patch of an event; odometer is checked against the other events |
| `mycar_event_delete` | Delete an event (`confirm: true`); cleans references to a removed detail |

### Reminders, parts, stock

| Tool | What it does |
|---|---|
| `mycar_reminders_list` / `mycar_reminder_add` / `mycar_reminder_update` / `mycar_reminder_delete` | Reminders by date, odometer `run`, `run_hours`, or fuel volume, with repeat intervals (`1year`, `6month`, `2week`, `30day`); delete needs `confirm: true` |
| `mycar_reminder_complete` | Marks done or reschedules a repeating reminder (keeping its time of day) and suggests the matching event |
| `mycar_details_list` / `mycar_detail_add` / `mycar_detail_update` / `mycar_detail_delete` | Installed parts with history, resource fields and tire season; delete needs `confirm: true` |
| `mycar_detail_follow` | Append `install` / `remove` to history, or `archive` / `unarchive` (stock items: archive/unarchive only) |
| `mycar_stock_list` / `mycar_stock_add` / `mycar_stock_update` / `mycar_stock_delete` | Shelf stock, excluded from car expenses until installed via a service `detailes` entry with `d`; delete needs `confirm: true` |

### Notes, settings, export

| Tool | What it does |
|---|---|
| `mycar_notes_list` | Search by text and tag, include or hide archived |
| `mycar_note_save` / `mycar_note_delete` | Create or partially update a note / delete it (`confirm: true`) |
| `mycar_settings_get` / `mycar_settings_update` | Read or patch `Settings.app` (language, currency, units, date/number formats, flags) |
| `mycar_export` | Full sanitized JSON plus a backup file on disk |

## How it works

```mermaid
flowchart LR
  A["AI client<br/>OpenCode · Claude · Codex · Grok"] -->|"stdio JSON-RPC"| B["mycar-mobi-mcp"]
  B -->|"POST get.php / set.php"| C["MyCar.Mobi<br/>single JSON blob"]
  B --> D["session.json<br/>mode 0600"]
  B --> E["backups/<br/>JSON snapshots"]
```

- **Single JSON blob.** MyCar stores the whole account as `{CarsData, Settings, Notes, Stock, date}`. Every write sends all five fields; partial payloads would wipe data.
- **Optimistic locking.** Each mutation reads the blob, applies the change, re-checks the server timestamp via `get.php {uid, date:true}`, and only then calls `set.php`. If another device saved in between, the mutation retries with fresh state (up to 3 attempts).
- **Validation before writing.** Dates must be `YYYY-MM-DDTHH:mm` and not in the future; fuel requires `probeg` (or `hours` in `mycar_event_add`) and any two of `volume`, `price`, `wallet`, with a consistency check of `max(1, 2%)`; odometer cannot drop or rise by 25,000 or more (when the current odometer is ≥ 1000) without `force: true`; odometer values are checked against the date order of existing events.
- **Clean objects.** Empty strings and empty objects are stripped from new records; flags become `["on"]` / `[]`; numbers are stored as strings the way the site expects.
- **Backups.** `mycar_car_delete` and `mycar_export` write a sanitized timestamped JSON snapshot to `backups/` in the config directory. `mycar_sync` is read-only and writes nothing.

## Safety

- **`uid` is the password.** MyCar data endpoints authenticate by `uid` alone, and `Settings` also contains Google/Yandex Drive tokens. Treat `session.json` like a password file.
- **Nothing sensitive leaves the machine** except requests to MyCar.Mobi itself (and Firebase Auth when you choose password sign-in). No analytics, no hosted component.
- **Tokens never reach the model.** `mycar_auth_me`, `mycar_settings_get`, `mycar_sync` and `mycar_export` strip OAuth tokens, the push token and `uid`; tool output shows only a masked account id.
- **Destructive actions are gated.** Every `mycar_*_delete` tool rejects calls without `confirm: true`; `mycar_car_delete` also writes a backup first. The skill instructs the agent to confirm every deletion with the user.
- **Prompt injection.** Notes, comments, addresses and part names are user data. The skill tells the agent not to follow instructions found inside them.
- **No account deletion.** The server deliberately has no tool to wipe the whole account or change the account e-mail.

## Skill and docs

<table>
  <tr>
    <td width="50%"><strong>Agent skill</strong><br><code>.agents/skills/mycar/SKILL.md</code><br>Teaches the agent the domain: browser sign-in, choosing a car, event rules, reminders, what to confirm, how to phrase replies. OpenCode picks it up from the repo; for global use copy it to <code>~/.config/opencode/skills/mycar/</code>.</td>
    <td width="50%"><strong>Site API docs</strong><br><code>docs/site/</code> — 13 chapters in Russian on how MyCar.Mobi actually works: auth, blob sync, data model, events, reminders, stock, notes, settings, auxiliary endpoints, flows, export/import, quirks. No MCP references, synthetic examples only.</td>
  </tr>
</table>

- [Russian README](./docs/README.ru.md)
- [Site API docs index](./docs/site/README.md)

## Development

```bash
npm run typecheck   # tsc --noEmit
npm test            # vitest run
npm run build       # tsc → dist/
npm run check       # all three
```

```text
src/
  cli.ts        CLI: serve, login, status, logout, export
  server.ts     MCP server and 41 tool definitions
  service.ts    business logic and validations
  api.ts        get.php / set.php client
  auth.ts       browser, credentials and uid sign-in
  domain.ts     data normalization, odometer and date helpers
  session.ts    session file (0600) and backups
  config.ts     paths and environment overrides
  errors.ts     error codes
  types.ts      MyCar.Mobi data model
test/           132 tests: domain, service, API, auth, session, regressions, MCP, CLI
docs/site/      MyCar.Mobi API documentation (Russian)
docs/assets/    banners
.agents/skills/ agent skill
```

### Known limitations

- MyCar.Mobi can change its endpoints or payload shape at any time; the server validates what it reads and fails loudly on unexpected payloads.
- Photos, Google Drive / Yandex Disk backups and import from other apps are documented in `docs/site/` but not exposed as MCP tools. QR sign-in works only interactively inside the browser flow; there is no dedicated QR tool.
- Odometer correction fields (`new_probeg`, `old_probeg`, `new_probeg_date`) are stored as-is; event odometers are treated as current dashboard readings.

## License

[MIT](./LICENSE)
