---
title: Release notes
pageClass: changelog
titleTemplate: What changed in each version of NexTask
description: 'What each version of NexTask brings and why: new features, improvements and fixes of the free offline Kanban todo list for the desktop.'
---

# Release notes

What each version of NexTask brings, and why. NexTask updates itself, so you only have to restart it to get the latest one.

Versions that only update dependencies are not listed here: you will find them [on GitHub](https://github.com/Daarunia/NexTask/releases).

## Next version · Your own server, on your computers and your phone {#next}

NexTask can now run on a server of your own. The server comes as a Docker image that holds your data, and NexTask Client, a separate app, connects to it with an address and a token. Several computers can share the same boards, and each one sees the changes of the others live. The server can also welcome your AI assistant.

There is now an Android app too. It works on the same server: move a task with a long press, add one in a sentence, and find your planning, notes and checklists on your phone. Reminders ring even when the app is closed. Install it from the APK on the releases page; your server must be reachable over HTTPS.

Nothing changes for NexTask itself, which still keeps everything on your computer.

## 1.17 · Smart quick add, priorities and deadlines {#v1.17.0}

_December 28, 2026_

Write a task the way you would say it: NexTask picks the date, the repeat and the tags out of your sentence. Tasks can also carry a priority and a deadline, so that what matters stands out when the board fills up.

### New

- In the quick add window, type “Call the garage tomorrow 2pm #home”: the date, time, repeat and tags are recognized, in the five languages of the app. Anything recognized by mistake can be put back in the title.
- Give a task a low, medium or high priority, shown on its card. Filter the board by priority, or sort a column by it.
- Set a deadline apart from the start date. The task only becomes overdue once that day is over, and recurring tasks keep the gap between the two dates.
- Snooze a reminder from its notification: 10 minutes, 1 hour or tomorrow.
- Save the current board filter under a name, and apply it again in one click.
- AI assistants can search, read, write and complete your notes. A note you have open takes in their changes.

### Improved

- The app's internal server now only answers NexTask itself, thanks to a key renewed at each launch.

### Fixed

- The quick add window opens even if the previous one is still closing.

## 1.16 · A lighter app {#v1.16.0}

_December 22, 2026_

This version is about what you don't see: NexTask now takes less room in memory and on disk. Pages, languages and the editor wait until you need them, and a window left in the notification area gives its memory back after a while.

### New

- Hardware acceleration is now a setting. It is off by default, which uses less memory; turn it on if scrolling or animations feel less smooth.

### Improved

- NexTask uses less memory: pages, languages and the task editor are loaded only when you need them.
- When the app is hidden in the notification area, its window is released after 30 seconds, then reopens on the same page. It is kept if you have unsaved work.
- The Windows installer is about 10% smaller.

## 1.15 · Search the settings, a wider task dialog {#v1.15.0}

_December 10, 2026_

The settings had grown long enough to need their own search. The task dialog also becomes more comfortable: you choose its width, and a click outside closes it without risking what you typed.

### New

- Search the settings page to find an option without scrolling.
- Drag either side of the task dialog to widen it. The width is remembered, and a double-click restores the default.
- Type any version in a task, not only the ones listed in the settings.

### Improved

- Ctrl+F goes to the search field of the page you are on: board, archives, checklists, notes or settings.
- Click outside the task dialog to close it. If you changed something, NexTask asks before discarding it.

## 1.14 · Notes {#v1.14.0}

_November 28, 2026_

Not everything is a task. NexTask now has a place for what you want to keep, such as a recipe, a procedure or meeting minutes, and links it to the tasks that need it.

### New

- A Notes page to write in Markdown, with search, pinned notes and automatic saving.
- Type [[ in a task description or a note to mention a note, or create one on the spot. Renaming a note never breaks its mentions.
- Each note lists the tasks and notes that mention it, and board cards show a badge when their task mentions a note.
- Notes are included in data export and import.

### Fixed

- Bullets show again in the lists of Markdown previews.

## 1.13 · Access for AI assistants {#v1.13.0}

_November 20, 2026_

An AI assistant can now work with your board: ask it what is overdue, or have it write down an idea in the middle of a conversation. It goes through a local server that you switch on yourself, using the open MCP protocol.

### New

- Connect Claude Code or another MCP client to NexTask. The assistant can search your tasks, show your agenda, capture ideas, create, edit, move and archive tasks, and read their documents.
- Ready-made prompts for a daily review, a weekly review and sorting your inbox.
- The access is off by default. Turn it on in the settings, where you also find its token and the configuration to copy. It only accepts connections from your computer.
- The board refreshes on its own when an assistant changes something.

## 1.12 · Planning view and documents {#v1.12.0}

_November 7, 2026_

The board shows where your tasks stand; the Planning view shows when they happen. Both work on the same tasks, so moving a card on the calendar changes its date everywhere. Tasks can also carry the files they rely on.

### New

- A Planning view shows your tasks on a month or week calendar, for all your boards or the ones you choose. Drag a card to another day to reschedule it.
- Beside the calendar, a panel lists undated and overdue tasks. Recurring tasks show their upcoming dates.
- Attach documents to a task by dropping them on its dialog, then open them or save a copy. Size and number limits are in the settings.

### Improved

- Data export is now a .zip archive that includes the documents. Earlier .json exports can still be imported, and automatic backups include the documents too.

### Fixed

- Icons in the search filters and tags are centered again.

## 1.11 · Minute step for dates {#v1.11.0}

_November 2, 2026_

A small version that makes dates quicker to set: you decide how fine the choice of minutes should be.

### New

- Choose the minute step offered when you set a start date: 1, 5, 10, 15 or 30 minutes.

### Fixed

- A column stays opaque and keeps its color stripe while you drag it.

## 1.10 · Several boards {#v1.10.0}

_October 31, 2026_

One board was not enough to keep work and personal projects apart. Each board now has its own columns and tasks, while tags, checklist templates and settings stay shared by all of them.

### New

- Create several boards, each with its own columns. From the header, name, color, reorder or delete them, or copy their columns to a new board.
- Switch boards with Ctrl+1 to Ctrl+9.
- Send a task to another board from its card menu, with undo.
- Search the current board or all of them, filter the archives by board, and choose the board in the quick add window.
- Move your database to the folder of your choice, or open an existing one, from the settings.

## 1.9 · Checklists, card menu and keyboard {#v1.9.0}

_October 16, 2026_

The largest update to the board so far. Tasks can be split into steps, and most everyday actions are done without opening a task: with a right-click, from the menu of a column or from the keyboard.

### New

- Add a checklist to a task, see its progress on the card and tick items without opening the task.
- Save the checklists you reuse as templates on the new Checklists page, and apply them to a task or from the quick add window.
- Recurring tasks start each time with an unticked checklist.
- Right-click a card to open, duplicate, move, reschedule, tag or archive it.
- From its menu, a column can be renamed, colored, collapsed, sorted by start date or have all its tasks archived.
- Use the board from the keyboard: N for a new task, arrows to move between cards, Alt+arrows to move a card, Delete to archive it. The settings list every shortcut.
- Quick filters in the search: overdue, today, next 7 days and unfinished checklists.
- Search the archives, and expand an archived task to read its description and checklist.

### Improved

- Click anywhere on a card to open it.
- Cards show their start date, highlighted on the day and in orange once it has passed.
- A navigation bar on the left leads to the board, checklists, archives and settings.
- The task dialog asks before discarding changes, and Save and new lets you add several tasks in a row.

## 1.8 · Five languages and global search {#v1.8.0}

_October 13, 2026_

NexTask now speaks five languages, and a search bar finds a task without looking through every column.

### New

- NexTask is available in English, French, Spanish, Brazilian Portuguese and Simplified Chinese. It follows your system language, or the one you pick in the settings.
- A search bar in the header (Ctrl+F) finds tasks by title, description and tag, ignoring case and accents.

### Improved

- The task dialog is more compact, with two columns and a larger title.

## 1.7 · Markdown and automatic updates {#v1.7.0}

_October 8, 2026_

Descriptions can now be laid out, with lists, links and headings. It is also the first version that updates itself: from here on, new versions arrive without downloading an installer.

### New

- Write task descriptions in Markdown, with a toolbar and a preview.
- NexTask downloads new versions in the background and installs them when you restart or quit. You can turn this off in the settings.
- Save a task with Ctrl+S or Ctrl+Enter.
- An icon marks the cards that have a description; hover it to read the beginning.

### Improved

- Links open in your default browser.

### Fixed

- Saving twice in a row no longer creates the task twice.
- Cards are centered in their column again.

## 1.6 · Recurring tasks and quick add {#v1.6.0}

_October 4, 2026_

Two ways to stop keeping things in your head: tasks that come back on their own, and a shortcut to write one down without leaving the application you are in.

### New

- Repeat a task on a schedule, including on the third Thursday or the last day of the month, or a few days after the previous one is archived.
- Have the next task created a few days ahead, and pause, resume or stop a series from the settings.
- Add a task from any application with a global keyboard shortcut (Ctrl+Alt+N on Windows).
- Undo an archive or a permanent deletion from the message that appears, or with Ctrl+Z.

### Improved

- The settings page has a menu to jump to each section, and scrollbars are thinner and match the theme.

### 1.6.2 · Order and reminder fixes {#v1.6.2}

_October 7, 2026_

- Clicking a reminder brings NexTask to the front and opens the task.
- Editing a task no longer changes the order of the cards in its column.

### 1.6.1 · Display fixes {#v1.6.1}

_October 6, 2026_

- A column taller than the window can be scrolled to its last cards.
- Card titles use the full width of the card, and very long words no longer overflow.

## 1.5 · A full settings page {#v1.5.0}

_October 2, 2026_

NexTask gets a real settings page, and your data gets a safety net: archives you can go back to, exports, and a daily backup if you want one.

### New

- A settings page, opened from the header: theme that follows the system, interface size, versions offered for tasks, tags, and a reset to defaults.
- An archives page to restore archived tasks or delete them for good, with an optional automatic purge.
- Export and import your data, with an optional daily backup that keeps the last seven copies.
- Keep NexTask running in the notification area and launch it when you log in, so you don't miss a reminder.
- Turn reminders off, or choose whether they stay on screen or fade out.
- More options: confirm before archiving, add new tasks at the top or bottom, remember the tag filter, reopen the window where you left it.

### Improved

- Deleting a column that still holds tasks asks for confirmation.

## 1.4 · Tags {#v1.4.0}

_October 1, 2026_

Columns say how far a task has got; tags say what it is about. You can color them, combine them and keep only the ones that interest you on the board.

### New

- Add colored tags to your tasks: create, rename, recolor or delete them from the task, and see them on the cards.
- Filter the board by tag.
- Each column shows its number of cards.

### Improved

- Eight color themes, each with matching grays, replace the previous sixteen colors.
- Drag and drop is smoother, and a card can be dropped anywhere along a column.

### Fixed

- Dragging a card no longer selects the text of the board.

## 1.3 · More reliable saving {#v1.3.0}

_September 29, 2026_

No new feature here, but a board you can trust: what you see is what is saved, and NexTask says so when something goes wrong.

### Improved

- When a change cannot be saved, NexTask tells you and puts the board back as it was.
- If the board fails to load, an error message with a retry button appears.

### Fixed

- Moving columns several times in a row now keeps the right order.
- Tasks no longer disappear from the board after it has been open for a while.
- Database updates and column deletions are applied completely or not at all.

## 1.2 · Board fixes {#v1.2.0}

_September 28, 2026_

This version fixes the moves and edits that were sometimes lost on the board, and makes the task form clearer.

### Improved

- The task form checks your input and points out a missing title.
- Double-clicking a column name selects it, ready to be replaced.

### Fixed

- Moving a card and then putting it back where it was is saved correctly.
- Archiving or editing a card right after moving it now works as expected.
- Clearing the start date of a task is now saved.

## 1.1 · Reminders {#v1.1.0}

_August 30, 2026_

A task can now call you back: give it a date, and NexTask notifies you when the time comes.

### New

- Give a task a start date and get a desktop notification when it arrives.

### Improved

- The app has its own icon.

### 1.1.2 · Reminders that stay on screen {#v1.1.2}

_September 16, 2026_

- On Windows, reminders stay on screen until you dismiss or click them, instead of vanishing after a few seconds.

### 1.1.1 · One window at a time {#v1.1.1}

_August 31, 2026_

- NexTask can no longer be opened several times at once.

## 1.0 · First version {#v1.0.0}

_March 31, 2026_

The first version of NexTask lays the foundations: a Kanban board that works offline and keeps everything on your computer.

### New

- A Kanban board on your desktop: create, edit, archive and drag tasks between columns.
- Create, rename, reorder and delete columns.
- Light and dark themes, with the accent color of your choice.
- Your data is stored in a local database, on your computer.

### 1.0.2 · Settings that are remembered {#v1.0.2}

_April 7, 2026_

- A new installation starts with ready-made columns.
- The light or dark theme and the accent color are kept when you restart the app.

### 1.0.1 · Drag and drop fix {#v1.0.1}

_April 1, 2026_

- Tasks no longer disappear after being moved or archived.
