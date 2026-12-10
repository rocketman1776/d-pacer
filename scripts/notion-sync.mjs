#!/usr/bin/env node
// Keeps the Notion "Tasks" board in step with git: one card per commit.
//
//   commit <sha>                 new card in "In progress" (post-commit hook)
//   rewrite                      reads "old new" pairs on stdin and moves cards to the
//                                rewritten commits (post-rewrite hook: amend, rebase)
//   move <status> <before> <after>
//                                moves the cards for every commit in before..after to
//                                <status>, making any that are missing (GitHub Actions)
//
// Needs NOTION_TOKEN (from the environment or .env.local) for an integration the
// Tasks database is shared with. Without it the script does nothing.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DATABASE_ID = "3f7fe840-32b9-8005-bc9c-d3f93c45583d";
const REPO_URL = "https://github.com/rocketman1776/d-pacer";
const ORDER = ["Not started", "In progress", "Beta", "Live", "Done"];

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const root = git("rev-parse", "--show-toplevel");

function token() {
  if (process.env.NOTION_TOKEN) return process.env.NOTION_TOKEN;
  const file = join(root, ".env.local");
  if (!existsSync(file)) return "";
  const line = readFileSync(file, "utf8")
    .split("\n")
    .find((l) => l.startsWith("NOTION_TOKEN="));
  return line ? line.slice("NOTION_TOKEN=".length).trim().replace(/^["']|["']$/g, "") : "";
}

const TOKEN = token();

async function notion(method, path, body) {
  const res = await fetch(`https://api.notion.com/v1/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Notion-Version": "2022-06-28",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Notion ${method} ${path}: ${res.status} ${json.message}`);
  return json;
}

// ---- commit details -------------------------------------------------------

function commitInfo(sha) {
  const full = git("rev-parse", sha);
  const [subject, author, date] = git("show", "-s", "--format=%s%x00%an%x00%as", full).split("\0");
  const body = git("show", "-s", "--format=%b", full)
    .split("\n")
    .filter((l) => !/^Co-Authored-By:/i.test(l))
    .join("\n")
    .trim();
  const files = git("show", "--numstat", "--format=", full)
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [add, del, ...path] = l.split("\t");
      return { add, del, path: path.join("\t") };
    });
  const added = files.reduce((n, f) => n + (Number(f.add) || 0), 0);
  const removed = files.reduce((n, f) => n + (Number(f.del) || 0), 0);
  const isMerge = git("show", "-s", "--format=%p", full).split(" ").length > 1;
  return { full, short: full.slice(0, 7), subject, author, date, body, files, added, removed, isMerge };
}

const text = (content, extra = {}) => ({ type: "text", text: { content: content.slice(0, 2000), ...extra } });
const block = (type, rich) => ({ object: "block", type, [type]: { rich_text: rich } });

function properties(c, status) {
  const props = {
    Name: { title: [text(c.subject)] },
    Summary: {
      rich_text: [
        text(`Commit ${c.short} · ${c.files.length} file${c.files.length === 1 ? "" : "s"} · +${c.added} −${c.removed}`),
      ],
    },
  };
  if (status) props.Status = { status: { name: status } };
  return props;
}

function children(c) {
  const blocks = [
    block("paragraph", [
      text(`${c.short}`, { link: { url: `${REPO_URL}/commit/${c.full}` } }),
      text(` · ${c.author} · ${c.date}`),
    ]),
    block("heading_2", [text("Summary")]),
  ];
  const paragraphs = c.body ? c.body.split(/\n\s*\n/) : [c.subject];
  for (const p of paragraphs) blocks.push(block("paragraph", [text(p.replace(/\n(?!\s*[-*] )/g, " "))]));
  blocks.push(block("heading_2", [text(`Files changed (+${c.added} −${c.removed})`)]));
  const shown = c.files.slice(0, 90);
  for (const f of shown) {
    const counts = f.add === "-" ? "binary" : `+${f.add} −${f.del}`;
    blocks.push(block("bulleted_list_item", [text(f.path, { link: null }), text(`  ${counts}`)]));
  }
  if (c.files.length > shown.length) {
    blocks.push(block("paragraph", [text(`…and ${c.files.length - shown.length} more files.`)]));
  }
  // Notion takes at most 100 blocks per request.
  return blocks.slice(0, 100);
}

// ---- board operations -----------------------------------------------------

async function findCard(sha) {
  const res = await notion("POST", `databases/${DATABASE_ID}/query`, {
    filter: { property: "Summary", rich_text: { contains: `Commit ${sha.slice(0, 7)} ` } },
    page_size: 1,
  });
  return res.results[0];
}

async function createCard(c, status) {
  await notion("POST", "pages", {
    parent: { database_id: DATABASE_ID },
    properties: properties(c, status),
    children: children(c),
  });
  console.log(`created "${c.subject}" in ${status}`);
}

async function replaceBody(pageId, c) {
  let cursor;
  do {
    const res = await notion("GET", `blocks/${pageId}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ""}`);
    for (const b of res.results) await notion("DELETE", `blocks/${b.id}`);
    cursor = res.has_more ? res.next_cursor : undefined;
  } while (cursor);
  await notion("PATCH", `blocks/${pageId}/children`, { children: children(c) });
}

async function onCommit(sha) {
  // A rebase replays commits through post-commit; post-rewrite moves their cards instead.
  const gitDir = git("rev-parse", "--git-dir");
  if (existsSync(join(gitDir, "rebase-merge")) || existsSync(join(gitDir, "rebase-apply"))) return;
  const c = commitInfo(sha);
  if (c.isMerge) return;
  if (await findCard(c.full)) return;
  await createCard(c, "In progress");
}

async function onRewrite(input) {
  for (const line of input.split("\n").filter(Boolean)) {
    const [oldSha, newSha] = line.split(" ");
    const c = commitInfo(newSha);
    const card = await findCard(oldSha);
    if (!card) {
      if (!(await findCard(c.full))) await createCard(c, "In progress");
      continue;
    }
    await notion("PATCH", `pages/${card.id}`, { properties: properties(c) });
    await replaceBody(card.id, c);
    console.log(`updated "${c.subject}" (${oldSha.slice(0, 7)} → ${c.short})`);
  }
}

function commitsInPush(before, after) {
  const zero = /^0+$/;
  try {
    if (before && !zero.test(before)) return git("rev-list", "--no-merges", "--reverse", `${before}..${after}`).split("\n").filter(Boolean);
  } catch {
    // before is gone after a force push; fall through
  }
  // New branch or force push: take the commits not yet on main, or just the tip.
  const range = git("rev-list", "--no-merges", "--reverse", "--max-count=50", `origin/main..${after}`).split("\n").filter(Boolean);
  return range.length ? range : [git("rev-parse", after)];
}

async function onMove(status, before, after) {
  for (const sha of commitsInPush(before, after)) {
    const c = commitInfo(sha);
    const card = await findCard(c.full);
    if (!card) {
      await createCard(c, status);
      continue;
    }
    const current = card.properties.Status?.status?.name;
    // Never move a card backwards, e.g. a commit already Live showing up in a beta push.
    if (ORDER.indexOf(current) >= ORDER.indexOf(status)) continue;
    await notion("PATCH", `pages/${card.id}`, { properties: { Status: { status: { name: status } } } });
    console.log(`moved "${c.subject}" ${current} → ${status}`);
  }
}

const [cmd, ...args] = process.argv.slice(2);
if (!TOKEN) {
  console.log("notion-sync: no NOTION_TOKEN, skipping");
  process.exit(0);
}
try {
  if (cmd === "commit") await onCommit(args[0] ?? "HEAD");
  else if (cmd === "rewrite") await onRewrite(readFileSync(0, "utf8"));
  else if (cmd === "move") await onMove(args[0], args[1], args[2]);
  else throw new Error(`unknown command: ${cmd}`);
} catch (err) {
  console.error(`notion-sync: ${err.message}`);
  process.exit(1);
}
