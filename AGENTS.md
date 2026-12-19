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

| Agent | Sidebar session | Role |
|---|---|---|
| `pace-designer` | Pace Designer | Specs pacing and planner rules (read-only) |
| `ui` | UI (ui-builder) | React/Tailwind front end in `src/` and `recap/` |
| `infrastructure` | Infrastructure (backend-smith) | Garmin Lambda in `api/`, Clerk auth, `infra/` |
| `debug` | Debug (playtester) | QA in the preview browser, reports bugs (read-only) |
| `marketer` | Marketer | Launch plans and copy drafts to get users (drafts only) |
| `seo` | SEO | Search ranking: titles, meta, structured data, sitemap, copy |
| `security` | Security | Reviews risky changes before main and sweeps for holes (read-only) |

Rules for Big Brain:
- Give each subagent a self-contained brief: goal, files, what "done" means.
- Run `ui` and `infrastructure` in parallel only when their files don't overlap.
- Each agent session does its whole job by itself. It does NOT start extra workers (subagents) on its own.
- **"Swarm it"**: only when the user says swarm, Big Brain tells the agent sessions on the job that they may start subagents of their own kind to go faster (Marketer starts more `marketer` workers, UI more `ui` workers, and so on). The session splits the work, gives each worker files that don't overlap, then checks and merges the results and reports back as usual. Without the word swarm, no extra workers.
- Every job goes to its agent's own sidebar session (table above) by message, so the user can watch it work: front end to UI, server/AWS/Garmin/Clerk to Infrastructure, search to SEO, pacing rules to Pace Designer, marketing to Marketer, testing to Debug, security reviews to Security. Don't use hidden background subagents for this.
- Every change goes through `debug` before it is called done.
- Before a merge to `main`, any change that touches sign-in, `api/`, `infra/`, `csp.json`, secrets or dependencies also goes through `security`. A BLOCK from Security stops the merge until it is fixed or the user decides to ship anyway.
- **Publishing is Big Brain's job, and only Big Brain's.** Big Brain is the only session that commits, pushes or merges in git; agent sessions and their workers never do. AWS picks up changes when git is updated, so pushing to the deploy branch IS deploying. Commit and push only when the user says so; work happens on `beta`, and `main` is the production release.
- The marketer only drafts. The user approves and posts anything public.

Saved workflow: `.claude/workflows/dpacer-feature.js` runs design → build (UI and backend in parallel) → playtest → fix (up to 2 fix rounds) → marketer drafts launch copy (skip with `market: false`). Run it with `{name: "dpacer-feature", args: {task: "..."}}` when the user asks for a workflow run. It never commits or pushes.
