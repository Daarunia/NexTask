# NexTask — Kanban Todo List Desktop App

> A fast, offline Kanban todo list and task manager for the desktop, built with Electron, Vue 3, Prisma and SQLite.

[![Latest release](https://img.shields.io/github/v/release/Daarunia/NexTask)](https://github.com/Daarunia/NexTask/releases/latest)
[![License](https://img.shields.io/github/license/Daarunia/NexTask)](LICENSE)

**NexTask** is a free, open-source **desktop todo app** that organizes your tasks on a **Kanban board**. Everything is stored locally in a SQLite database: no account, no cloud, no tracking. It is designed to stay out of your way, with a global quick-add shortcut, recurring tasks, reminders and a tray icon.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/public/screenshots/board-dark.png">
    <img alt="NexTask Kanban board with tasks, colored tags, checklist progress and recurring tasks" src="docs/public/screenshots/board-light.png">
  </picture>
</p>

## Download

Grab the latest Windows installer (`NexTask.Setup.x.y.z.exe`) or portable zip from the [**Releases page**](https://github.com/Daarunia/NexTask/releases/latest).

macOS and Linux builds can be produced from source (see [Build](#build)).

## Features

<img align="right" width="300" alt="Task editor with a checklist and a weekly recurrence rule" src="docs/public/screenshots/task-dialog.png">

- **Kanban board** with customizable columns (stages) and drag-and-drop to reorder tasks and columns. A click anywhere on a card opens it, `N` creates a task, the arrow keys move between cards (`Alt`+arrows move the card itself, `Del` archives it), and a right click (or `Shift+F10`) gives the card actions: duplicate it with its tags and checklist, toggle its tags, set its priority, move it to another column (even while filtering), to the top or bottom of its column, reschedule it to today, tomorrow or next Monday, or archive it. A column can be renamed, colored, sorted by start date, deadline or priority, archived in one go or collapsed into a narrow strip. The task dialog can save and start the next task (`Ctrl+Shift+Enter`), and asks before dropping unsaved changes. Every shortcut is listed in the settings.
- **Planning view** next to the Kanban board: a month or week calendar of the tasks of all your boards, or only the ones you pick. Drag a card to another day to reschedule it (its time, column and position stay), click a day to create a task on it, and schedule undated or overdue tasks from a side panel. The upcoming dates of recurring tasks appear as read-only previews. `Alt`+arrows move a card by a day or a week.
- **Multiple boards** to keep work, personal projects or anything else apart, each with its own columns and tasks. Switch boards from the picker next to the logo or with `Ctrl+1` to `Ctrl+9`, create one with the default columns, a copy of another board's columns or none, then rename, recolor, reorder or delete it (its tasks go to the archives). A task can be sent to another board from its card menu, its recurring series follows it. Tags, checklist templates and settings are shared by all boards.
- **Checklists** to split a task into steps, with progress shown on its card where items can be ticked without opening the task, and reusable templates managed from their own page.
- **Quick add from anywhere** with a global shortcut (`Ctrl+Alt+N` / `Cmd+Alt+N`), even when the window is hidden, optionally filled from a checklist template. Type `Call the garage tomorrow 2pm #home` or `Water the plants every monday`: the date, repeat and tags are picked out of the text, in the app's language.
- **Recurring tasks** (daily, weekly, monthly, yearly) with flexible rules: specific weekdays, nth weekday of the month, end date or occurrence count, pause and resume.
- **Reminders** through native desktop notifications based on each task's start date, with snooze buttons (10 minutes, 1 hour, tomorrow), also shown on its card and highlighted on the day and once overdue.
- **Global search** from the header (`Ctrl+F`): filter the board by text (title, description and checklist items), by tags and by quick filters (overdue, today, next 7 days, unfinished checklist, priority), or jump straight to a task, on the current board or across all boards. Name a filter you use often ("Overdue + work") to reapply it in one click.
- **Deadlines** apart from the start date, marked on the cards: a task with a deadline is only overdue once that day is over, and recurring tasks keep the gap between both dates.
- **Priorities** (low, medium, high) shown on the cards, carried over by recurring tasks.
- **Tags** with a color palette to categorize and filter tasks.
- **Task versions** to group tasks by release or milestone.
- **Archives** for completed tasks, searchable, filterable by board and expandable to read a task again, with optional automatic purge after 30, 90 or 365 days.
- **Undo** for destructive actions.
- **Automatic daily backups** of the database (the last 7 are kept).
- **JSON import / export** of all your data.
- **Light, dark or system theme**, custom accent color and adjustable interface scale.
- **Available in English, French, Spanish, Portuguese and Simplified Chinese**, following the system language or chosen in the settings.
- **System integration**: minimize to tray, launch at startup, remembers window size and position.
- **AI assistant access (MCP)**, optional and off by default: let Claude Code or another MCP client search your boards and notes and capture tasks, through a local, token-protected server (see [AI assistants (MCP)](#ai-assistants-mcp)).
- **100% offline and private**: your data never leaves your computer.

<br clear="right">

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/public/screenshots/checklists-dark.png">
    <img width="760" alt="Checklist templates page with a Release template and its six items" src="docs/public/screenshots/checklists-light.png">
  </picture>
</p>

## AI assistants (MCP)

NexTask can act as a second brain for an AI assistant such as Claude Code, through the [Model Context Protocol](https://modelcontextprotocol.io). The access is **off by default**; once enabled, the assistant can read and add to your boards and notes. It cannot delete tasks, notes or documents.

### What the assistant can do

Tools, as exposed by the server:

| Area      | Tools                                                                                                    |
| --------- | -------------------------------------------------------------------------------------------------------- |
| Read      | `overview` (boards, columns, tags, counts), `search_tasks`, `get_task`, `agenda` (overdue and upcoming)  |
| Write     | `capture`, `create_task`, `update_task`, `move_task`, `archive_task`, `restore_task`, `update_checklist` |
| Notes     | `search_notes`, `get_note`, `create_note`, `update_note`                                                 |
| Documents | `read_document` (a document attached to a task), `attach_note` (attach a Markdown note to a task)        |

Review prompts, which you launch from your assistant (in Claude Code, `/mcp__nextask__daily-review`). They only ask for proposals, numbered, and wait for your answer before writing anything:

- `daily-review`: overdue tasks and today's agenda, with a new date, an archive or keeping each overdue task.
- `weekly-review`: what you finished this week, what is overdue or coming up, and active tasks that have not moved for 30 days.
- `process-inbox` (argument: board name): sorts the tasks of the board's first column (title, tags, column, date, checklist).

### Enable it

1. Open **Settings** → **AI assistants** and turn on **Enable MCP access**.
2. The status line shows the URL the server listens on, `http://127.0.0.1:47800/mcp` by default. The port can be changed there (after a change, set up the assistant again).
3. **Access token**: use **Show** to read it, or **Regenerate** to replace it (assistants already set up then have to be configured again).
4. **Set up the assistant** copies a ready-made configuration, token included, to the clipboard: the Claude Code command, or a JSON configuration.

### Configure a client

The server speaks Streamable HTTP and expects the token in an `Authorization: Bearer` header. With Claude Code:

```bash
claude mcp add --transport http nextask http://127.0.0.1:47800/mcp --header "Authorization: Bearer <your-token>"
```

For a client that only supports stdio (Claude Desktop…), the JSON configuration copied from the settings relays the endpoint through [`mcp-remote`](https://www.npmjs.com/package/mcp-remote):

```json
{
  "mcpServers": {
    "nextask": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "http://127.0.0.1:47800/mcp",
        "--allow-http",
        "--header",
        "Authorization:Bearer <your-token>"
      ]
    }
  }
}
```

### Security

- The server listens on `127.0.0.1` only, on a port of its own (separate from the app's local API), and only runs while the setting is on.
- Every request needs the token (256 random bits, compared in constant time). Browser requests (with an `Origin` header) and requests with a foreign `Host` header are refused, and requests are rate limited.
- The token is encrypted with the system keychain through Electron's `safeStorage` (DPAPI on Windows, Keychain on macOS, libsecret on Linux). If no keychain is available, it is stored unencrypted and a warning is logged.
- The tools go through the app's API, never straight to the database, so the same validation applies as in the interface.

## Tech stack

| Layer    | Technologies                                         |
| -------- | ---------------------------------------------------- |
| Desktop  | Electron, electron-builder                           |
| Frontend | Vue 3, Pinia, PrimeVue, vue-i18n, TailwindCSS, Vite  |
| Backend  | Fastify (embedded local API), Prisma ORM, SQLite     |
| Testing  | Playwright end-to-end tests driving the Electron app |

## Getting started (development)

### Prerequisites

- **Node.js** 24 or later
- **npm** 12 or later

### Install and run

```bash
git clone https://github.com/Daarunia/NexTask
cd NexTask
npm install
npm run dev
```

`npm run dev` starts Vite and Electron together with hot reload.

### Build

```bash
npm run build:win    # Windows (NSIS installer + zip)
npm run build:mac    # macOS
npm run build:linux  # Linux (snap)
```

Packaged apps are written to the `dist/` folder.

### Tests

```bash
npm test
```

## NexTask Client and server

NexTask can also keep its tasks on a server of your own, for example on a home server, and share them between
several computers. Two pieces:

- the **NexTask server**, the NexTask API under plain Node, shipped as a Docker image;
- **NexTask Client**, a separate desktop app (`NexTask-Client-Setup-x.y.z.exe` on the Releases page) that works on
  that server instead of a local database. It does not embed the API, SQLite or Prisma, and installs next to
  NexTask without sharing its settings.

Download [`compose.yaml`](compose.yaml), start the server next to it, then open NexTask Client and enter its address
and token:

```bash
NEXTASK_TOKEN=<at least 32 characters> docker compose up -d
```

The image, `ghcr.io/daarunia/nextask-server` (amd64), is published with each release, and the data stays in a volume.
`NEXTASK_VERSION` picks a version instead of the latest one. To update: `docker compose pull`, then
`docker compose up -d`. Update NexTask Client too when the API version changes.

Without Compose:

```bash
docker run -d -p 3000:3000 -v nextask-data:/data -e NEXTASK_TOKEN=<at least 32 characters> ghcr.io/daarunia/nextask-server
```

To build the image from source: `docker build -t nextask-server .`

The token travels with every request: put the server behind an HTTPS reverse proxy when it is reachable from
outside your network (NexTask Client warns about a plain `http://` address that is not local). One token per
server, shared by all its clients. Moving from NexTask to a server: export your data from NexTask, then import it
in NexTask Client.

Each client sees the changes of the others live, through a stream it keeps open on the server (`GET /events`,
Server-Sent Events): a reverse proxy must not buffer it. A reminder shows on the first client that picks it up.

Without Docker: `npm run build:server`, then `NEXTASK_TOKEN=… npm run start:server` (data in `./data`).

| Variable               | Default                         | Purpose                                                                  |
| ---------------------- | ------------------------------- | ------------------------------------------------------------------------ |
| `NEXTASK_TOKEN`        | required                        | Clients send it as `Authorization: Bearer <token>`                       |
| `NEXTASK_DATA_DIR`     | `./data` (`/data` in the image) | Database, task documents and backups                                     |
| `PORT` / `HOST`        | `3000` / `0.0.0.0`              | Listening address                                                        |
| `NEXTASK_LOCALE`       | `en`                            | Language of the initial board, and of requests without `Accept-Language` |
| `NEXTASK_CORS_ORIGINS` | none                            | Extra allowed web origins (the Android app always is), comma-separated   |
| `NEXTASK_MCP`          | off                             | `1` opens the MCP access of AI assistants on `/mcp`                      |
| `TZ`                   | UTC in the image                | Time zone of recurrences and reminders, e.g. `Europe/Paris`              |

`GET /health` answers without a token, with the server version, its API version and the oldest one it still
accepts (a client refuses a server it cannot understand). Data settings (task versions, archive purge, backups, document limits) are stored on the
server and changed from the settings of any client, or through `PATCH /settings`.

With `NEXTASK_MCP=1`, an AI assistant connects to the server itself, with the server's token, and gets the same tools
as in [AI assistants (MCP)](#ai-assistants-mcp). Its token gives access to the whole API, not only to these tools:

```bash
claude mcp add --transport http nextask https://<your-server>/mcp --header "Authorization: Bearer <your-token>"
```

### Android app

The Android app (Android 8 or later) works on the same server. Download `NexTask-Android-x.y.z.apk` from the Releases
page, open it on the phone, allow the installation, then enter the address and token of the server.

- A plain `http://` address works, with a warning outside the local network: the token then travels unencrypted. Prefer
  HTTPS (reverse proxy, Tailscale) as soon as you leave home, with a certificate the phone trusts.
- The token is encrypted by the Android Keystore and never backed up.
- Reminders are scheduled on the phone each time the app reads its tasks. They also ring on your computers, and a task
  added elsewhere while the app is closed only rings once the app has been opened again.
- There is no offline mode, and no automatic update: the app tells you when a new version is out.

Development, without a phone: `npm run dev:mobile` serves the app on `http://localhost:8090` (start the server with
`NEXTASK_CORS_ORIGINS=http://localhost:8090`), and `npm run test:mobile` runs its tests in Chromium. Building an APK
needs the Android SDK and a JDK 21: `npm run build:android -- --debug`, result in `dist/android`. See
[mobile/README.md](mobile/README.md) for the signing key and the checks to do on a phone.

### Building and testing NexTask Client

```bash
npm run build:client:win      # NexTask Client installer, in dist/client (or :mac, :linux)
npm run check:client-bundle   # fails if its app.asar contains the API or the database
npm run test:server           # the server image, tested as a black box (Docker required)
npm run test:e2e:remote       # the E2E specs, NexTask Client against one server container per worker (Docker required)
```

`NEXTASK_EDITION=client npm run dev` runs NexTask Client in development. Its renderer is then served by Vite: start
the server with `NEXTASK_CORS_ORIGINS=http://localhost:8080` so it accepts its requests (the packaged app loads its
renderer from a file and needs no allowed origin).

## License

Released under the [Apache 2.0 License](LICENSE). Third-party licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
