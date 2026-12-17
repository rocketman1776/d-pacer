# figma-make-app

React + Vite + Tailwind CSS project running inside Figma Make.

## Development Server

A Vite development server is **already running** on `$PORT` (default 8443). You don't need to start it manually.

- Preview URL: The user can access the running app through the preview panel
- Hot reload: Changes to source files are reflected immediately

## Project Structure

This is the canonical project structure. Start with task-relevant files below. Only follow imports or inspect other files when required, when a documented path is missing, or when the repository contradicts this guide.

- `src/main.tsx` - React entrypoint; imports `src/index.css` and mounts `src/App.tsx` into the `#root` element
- `src/App.tsx` - Primary application component and the usual starting point for UI work
- `src/index.css` - Global CSS entrypoint and Tailwind CSS v4 import
- `index.html` - Vite HTML shell containing the `#root` element and loading `src/main.tsx`
- `package.json` - Project dependencies and the Vite build, development, preview, and formatting scripts
- `vite.config.ts` - Vite configuration with React, Tailwind CSS v4, and Figma Make plugins plus the `@` alias for `src`
- `.mise.toml` - Toolchain versions for Node.js and pnpm

## Dependencies

- Runtime: React 19 and React DOM 19
- Styling: Tailwind CSS v4 with the `@tailwindcss/vite` plugin
- Build tooling: Vite 8, TypeScript 5.7, and `@vitejs/plugin-react`
- Formatting: oxfmt

## Styling

This project uses **Tailwind CSS v4** through the `@tailwindcss/vite` plugin configured in `vite.config.ts`. `src/index.css` imports Tailwind with `@import 'tailwindcss';`. Use Tailwind utility classes directly in JSX and put global CSS or Tailwind v4 theme customization in `src/index.css`. This scaffold does not need a Tailwind config file or PostCSS config.

`src/main.tsx` imports `src/index.css`, so global font wiring belongs in `src/index.css`. Keep CSS `@import` statements first, then add any `@font-face` rules and font-family defaults there.

## Code quality

- Use double quotes for strings containing apostrophes (`"We're here to help"`), or escape them in single-quoted strings. An unescaped apostrophe in a single-quoted string breaks the build.
- Ensure JSX tags are closed and braces are balanced.
- Export components as default exports.

## Team workflow: Big Brain and subagents

The main session is **Big Brain**, the boss. Big Brain plans, splits work into tasks, dispatches subagents (defined in `.claude/agents/`), reviews what they return, and decides what ships. For small edits Big Brain may just do the work directly.

Loop: **design → build → playtest → publish.**

| Agent | Role |
|---|---|
| `pace-designer` | Specs pacing and planner rules (read-only) |
| `ui` | React/Tailwind front end in `src/` and `recap/` |
| `infrastructure` | Garmin Lambda in `api/`, Clerk auth, `infra/` |
| `debug` | QA in the preview browser, reports bugs (read-only) |
| `marketer` | Launch plans and copy drafts to get users (drafts only) |
| `seo` | Search ranking: titles, meta, structured data, sitemap, copy |

Rules for Big Brain:
- Give each subagent a self-contained brief: goal, files, what "done" means.
- Run `ui` and `infrastructure` in parallel only when their files don't overlap.
- Every change goes through `debug` before it is called done.
- **Publishing is Big Brain's job.** AWS picks up changes when git is updated, so pushing to the deploy branch IS deploying. Commit and push only when the user says so; work happens on `beta`, and `main` is the production release.
- The marketer only drafts. The user approves and posts anything public.

Saved workflow: `.claude/workflows/dpacer-feature.js` runs design → build (UI and backend in parallel) → playtest → fix (up to 2 fix rounds) → marketer drafts launch copy (skip with `market: false`). Run it with `{name: "dpacer-feature", args: {task: "..."}}` when the user asks for a workflow run. It never commits or pushes.
