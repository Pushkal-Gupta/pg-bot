# Contributing to pg-bot

pg-bot is one Node script, `sync-portfolio.mjs`, run every 6 hours by a scheduled GitHub
Action. It keeps the open-source section of the owner's portfolio in sync with the
owner's upstream pull requests, editing the portfolio's HTML in place.

## Read this first: it runs with the owner's credentials

The workflow checks out a private repository with the owner's personal access token,
commits as the owner and pushes, which redeploys the live site. A change to this repo can
therefore act with the owner's identity. That shapes what is accepted:

- Changes to `.github/workflows/sync.yml`, to how secrets (`WEBDEV_PUSH_TOKEN`,
  `GIT_AUTHOR_EMAIL`) are used, or to the commit and push step get extra scrutiny and may
  be declined even if they work. Open an issue before writing one.
- Do not add triggers such as `pull_request` or `pull_request_target`, new third-party
  actions, broader token permissions, or anything that prints, logs or sends a secret or
  token anywhere.
- The script reads the portfolio's `OSS` array with `eval`. Do not widen what it
  evaluates or feed it input from anywhere other than the checked-out portfolio file.

## What is welcome

- Bug fixes in how the script finds, flips or inserts pull requests, or recounts the
  figures, as long as the edits stay surgical (see below).
- Clearer error messages and docs fixes.

## Discuss in an issue first

- Anything touching the workflow, secrets, permissions or the push step (see above).
- Changing which pull requests are auto-added (today: merged and approved only).
- Adding dependencies. The script uses Node built-ins only and has no `package.json`.

## Setup

You need Node 22 (the version the workflow uses). There is nothing to install.

## Checking a change

There are no tests. The portfolio repository is private, so outside contributors cannot
run the script end to end. Check what you can:

```sh
node --check sync-portfolio.mjs
```

If you have a copy of a portfolio file with the same `OSS` array format, a dry run prints
what would change without writing:

```sh
GH_TOKEN=$(gh auth token) node sync-portfolio.mjs path/to/index.html --dry
```

Never run it without `--dry` against a file you care about. The owner runs a dry run
against the real portfolio before merging.

## Making a change

1. Fork, then branch from `main`.
2. Keep each pull request small and about one thing.
3. In the pull request, say what changed, how you checked it, and link the issue.

Rules for this repository:

- Edits to the portfolio stay surgical: flip state lines and insert new entries in place,
  in the file's existing indentation and key order. Never rewrite or reformat the file;
  the hand-written summaries must survive.
- Keep the post-edit check: the script re-parses its result and deep-compares it with the
  data it meant to write, and aborts without writing on any mismatch.
- No secrets, tokens or email addresses in the code or the README.
- Do not commit a checkout of the portfolio (`webdev/` is in `.gitignore`).

## Reporting a bug

Open an issue with what the script printed (remove any token first), the command or
workflow run it came from, and your Node version if you ran it locally.

## License

By contributing, you agree that your contributions will be licensed under the same license as
this project (see [LICENSE](LICENSE)).
