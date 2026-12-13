# Kanquill

Every task in its place. Every detail within reach.

**Portfolio concept.** Kanquill is a personal portfolio build with fictional sample data. It is not client work, agency work, or a production operations tool. Tasks, comments, and preferences are saved only in your browser (`localStorage`). There is no account, no server database, and no analytics.

Source: [github.com/TreeNuts24/ops-board-app](https://github.com/TreeNuts24/ops-board-app)
Resume: [zighresume.com](https://zighresume.com)

## Features

- Board, List, Calendar, and Insights stay on the same task state.
- Drag-and-drop plus a keyboard/touch **Move to column** control.
- Per-column WIP limits, collapsible columns, and swimlanes (priority, assignee, tag).
- Command palette and keyboard shortcuts, each also available from a visible control.
- Card density and field visibility.
- Create, edit in place, duplicate, delete with undo, subtasks, comments, and blocker links that reject cycles.
- Search, filters, sort, and saved views.
- Multi-select and bulk edits.
- Task templates.
- JSON and CSV import/export, undo/redo, and reset to 15 fictional demo tasks.
- Light and dark themes.

## Architecture

Pure board logic lives in `src/lib/board` (types, dates, filters, grouping, WIP, dependency cycles, templates, schema, CSV, history, persistence, seed data). React UI in `src/components/kanquill` reads that logic through a small client store. The store hydrates after mount so server render and the browser do not disagree about `localStorage`. Markdown is parsed to a safe subset and rendered as React elements — task text is never injected as HTML.

## Shortcuts

| Keys             | Action                                  |
| ---------------- | --------------------------------------- |
| C                | New task                                |
| /                | Focus search                            |
| B / L / G / I    | Board, List, Calendar, Insights         |
| ?                | Shortcut cheat sheet                    |
| Esc              | Close the top layer, or clear selection |
| Cmd/Ctrl+K       | Command palette                         |
| Cmd/Ctrl+Z       | Undo the last board change              |
| Cmd/Ctrl+Shift+Z | Redo                                    |
| X                | Toggle selection of the focused task    |

Single-key shortcuts are ignored while typing. Text-field undo stays native; board undo runs when focus is not in a text field.

## Scripts

```bash
npm run typecheck
npm run lint
npm run format:check
npm run build
npm test
npm run test:e2e
npm run test:a11y
```

`test` runs the workspace unit checks and the Kanquill Vitest suite. `test:e2e` runs Playwright at 375, 768, and 1280. `test:a11y` runs axe-core in light and dark mode.
