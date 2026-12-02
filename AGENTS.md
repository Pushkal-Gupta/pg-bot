# AGENTS.md

## Project

`sync-portfolio.mjs` keeps the open-source section of the owner's portfolio
(`Pushkal-Gupta/WebDev`, private, `portfolio/index.html`) in sync with the owner's
upstream pull requests. A scheduled GitHub Action runs it every 6 hours with the owner's
token, commits as the owner and pushes. Core idea: edit the HTML surgically, verify the
result, and abort without writing on any mismatch.

## Commands

No dependencies, no build, no tests. Node 22 (workflow) with built-ins only.

```sh
node --check sync-portfolio.mjs                                       # syntax check
GH_TOKEN=$(gh auth token) node sync-portfolio.mjs <index.html> --dry  # print changes, write nothing
```

Dropping `--dry` writes the file. The real portfolio is private; you will usually not have it.

## Layout

- `sync-portfolio.mjs`: GraphQL fetch, plan (flips and adds), surgical edits, verify, write.
- `.github/workflows/sync.yml`: schedule + manual run; checks out WebDev, runs the script,
  commits and pushes.
- `README.md`: behaviour and the one-time secret setup.

## Conventions

- ES module, Node built-ins only (`node:fs`, global `fetch`). No `package.json`.
- Output HTML must match the file's existing indentation and key order (`n`, `closes`,
  `s`, `t`).

## Rules / don't

The workflow runs with `WEBDEV_PUSH_TOKEN` (write access to a private repo) and pushes as
the owner. Treat these as owner-only; propose changes in an issue, not a pull request:

- Do not change `.github/workflows/sync.yml`'s triggers, permissions, secrets, checkout
  of WebDev, or the commit/push step.
- Do not add `pull_request` or `pull_request_target` triggers, third-party actions, or
  steps that print, log, upload or send any token or secret.
- Do not widen what `eval` in `parseOSS` reads, or feed it anything but the portfolio file.
- Do not remove or weaken the post-edit deep compare (`eq(got, expected)` then abort).
- Never reformat or rewrite the portfolio file; only flip state lines and insert entries.
- Only merged and approved pull requests are auto-added; keep it that way unless an
  issue says otherwise.
- No secrets, tokens or email addresses in code or docs. Do not commit `webdev/`.
- Do not run the script without `--dry` against a real portfolio file.

## Before you finish

```sh
node --check sync-portfolio.mjs
```

In the pull request, say what you changed, how you checked it, and that the owner should
run a `--dry` run against the real portfolio before merging.
