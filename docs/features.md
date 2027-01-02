---
title: Features
titleTemplate: NexTask, offline Kanban todo list
description: 'Everything NexTask does: Kanban boards, calendar planning, recurring tasks, checklists, notes, search and local data.'
---

# Features

## Boards {#boards}

Name your own columns, give them a color, and drag tasks and columns around until the board matches how you work.

<Screenshot name="board" :width="1700" :height="741" alt="NexTask Kanban board with four columns, tasks with colored tags, checklist progress and recurring tasks" />

- **Several boards.** Keep work and personal projects apart, each with its own columns. Switch with <kbd>Ctrl</kbd> <kbd>1</kbd> to <kbd>Ctrl</kbd> <kbd>9</kbd>, and send a task to another board from its menu.
- **Card menu.** Right-click a card to duplicate, move, reschedule, tag, prioritize or archive it.
- **Column menu.** Rename, color or collapse a column, sort it by start date, deadline or priority, or archive all its tasks.
- **Tags and versions.** Color-coded tags to filter the board, and versions to group tasks by release or milestone.
- **Priorities.** Low, medium or high, shown on the cards.
- **Undo.** Archived or deleted something by mistake? <kbd>Ctrl</kbd> <kbd>Z</kbd> brings it back.

## Planning and deadlines {#planning}

The Planning view shows the tasks of all your boards, or only the ones you pick, on a month or week calendar.

- **Drag to reschedule.** Move a card to another day: its time, column and position stay the same.
- **Nothing forgotten.** A side panel lists the tasks that have no date yet or are overdue.
- **Look ahead.** Recurring tasks show their upcoming dates.
- **Deadlines.** Set one apart from the start date: the task only becomes overdue once that day is over.

## Quick add {#quick-add}

Press <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>N</kbd> in any application, even when NexTask is hidden, and write the task as you would say it. The date, repeat and tags are picked out of the text, in the language of the app:

| You type                           | NexTask creates                                           |
| ---------------------------------- | --------------------------------------------------------- |
| Call the garage tomorrow 2pm #home | “Call the garage”, tomorrow at 2:00 PM, with the tag home |
| Water the plants every monday      | “Water the plants”, repeated every Monday                 |

You can also choose the board, and start from a checklist template.

## Recurring tasks {#recurring}

Recurring tasks come back on schedule, or only once you've archived the previous one. You decide.

- **Flexible rules.** Every 2 weeks on Monday and Thursday, the 3rd Friday of the month, the last day of the month…
- **Ends when you want.** Never, on a date, or after a number of occurrences. You can also pause a series.
- **Created ahead of time.** Have the task appear a few days before it's due.
- **Nothing piles up.** A new occurrence is skipped while the previous one is still open.

<img class="shot-tall" src="/screenshots/task-dialog.png" width="672" height="854" loading="lazy" alt="NexTask task editor with a checklist and a weekly recurrence every Friday">

## Reminders {#reminders}

Give a task a start date and get a native desktop notification when it's time. Snooze it for 10 minutes, 1 hour or until tomorrow from the notification itself.

NexTask can stay in the notification area and launch when you log in, so that you don't miss one.

## Checklists {#checklists}

Break a task into steps, and keep the lists you repeat as templates.

<Screenshot name="checklists" :width="1060" :height="500" alt="NexTask checklist templates page with a Release template and its six items" />

- **Progress at a glance.** Each card shows how many items are done, and turns green once they all are.
- **Tick without opening.** Check items straight from the card on the board.
- **Reusable templates.** A release, a trip, a weekly review: apply one to any task or from the quick add window.

## Notes and documents {#notes}

- **Notes in Markdown.** A page of its own, with search, pinned notes and automatic saving.
- **Mentions.** Type `[[` in a task or a note to mention a note. Each note lists what mentions it, and renaming it breaks nothing.
- **Documents.** Drop files on a task to attach them, then open them or save a copy.

## Search {#search}

<kbd>Ctrl</kbd> <kbd>F</kbd> searches the titles, descriptions and checklist items of a board, or of all of them.

- **Quick filters.** Overdue, today, next 7 days, unfinished checklists, priority.
- **Saved filters.** Name a filter you use often and apply it again in one click.
- **Archives too.** Search archived tasks, and filter them by board.

## Your data {#your-data}

Everything lives in a local SQLite database, in the folder of your choice. NexTask works without an internet connection, and sends your tasks nowhere.

- No account, no cloud, no tracking.
- Optional daily backups, the last seven of which are kept.
- Import and export of all your data.
- Archives that can empty themselves after 30, 90 or 365 days.

## Made to feel yours {#appearance}

Light, dark or system theme, an accent color, an adjustable interface size. NexTask speaks English, French, Spanish, Portuguese and Chinese.

## Systems {#systems}

NexTask is published for Windows, as an [installer or a portable zip](https://github.com/Daarunia/NexTask/releases/latest). macOS and Linux builds can be produced from the [source code](https://github.com/Daarunia/NexTask#build).

Self-hosting? **NexTask Client** works on your own NexTask server (Docker image) instead of a local database: see the [README](https://github.com/Daarunia/NexTask#nextask-client-and-server). The **Android app** works on that same server: see [how to install it](https://github.com/Daarunia/NexTask#android-app).
