---
title: AI assistants
titleTemplate: NexTask and MCP
description: Connect Claude Code or another MCP client to NexTask to search your tasks, plan your week and capture ideas, on your computer only.
---

# AI assistants

NexTask can act as a second brain for an AI assistant such as Claude Code, through the [Model Context Protocol](https://modelcontextprotocol.io) (MCP). The access is **off by default**.

```text
> What's overdue on my Perso board?

  agenda · board: Perso
  2 overdue tasks: "Book the hotel" (since Monday)
  and "Renew passport" (since Nov 12).

> Note: buy trail shoes before the race

  capture · "Buy trail shoes before the race"
  Added to Perso › To do.
```

## What the assistant can do

- **Ask about your tasks.** Overdue work, this week's agenda, what you finished last month: it searches active and archived tasks.
- **Capture on the fly.** Ideas mentioned in a conversation land on your board, which refreshes on its own.
- **Your notes too.** It searches your notes, writes new ones and adds to existing ones.
- **Reviews.** Three ready-made prompts, `daily-review`, `weekly-review` and `process-inbox`, suggest what to reschedule, archive or sort. They wait for your answer before changing anything.

It cannot delete tasks, notes or documents.

## Turn it on

1. Open **Settings** → **AI assistants** and turn on **Enable MCP access**.
2. Under **Set up the assistant**, copy the ready-made configuration, token included: the Claude Code command, or a JSON configuration.
3. Run the command, or paste the configuration in your assistant.

With Claude Code, the command looks like this:

```bash
claude mcp add --transport http nextask http://127.0.0.1:47800/mcp --header "Authorization: Bearer <your-token>"
```

If you change the port or regenerate the token, set up the assistant again.

## Security

- The server only listens on your computer (`127.0.0.1`), and only runs while the setting is on.
- Every request needs the token, which is encrypted with the system keychain when there is one.
- What your assistant reads is then handled by that assistant: with an online service, the content it looks up leaves your computer.
