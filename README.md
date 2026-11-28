# pg-bot

Keeps [the portfolio](https://github.com/Pushkal-Gupta/WebDev)'s open-source
section in sync with my upstream pull-request activity, automatically, so it
never has to be updated by hand.

Every 6 hours a scheduled GitHub Action runs `sync-portfolio.mjs`. For each repo
tracked on the portfolio it asks GitHub for every PR I authored, then:

- flips a PR's state on the card when it changes (open / approved → merged),
- adds any genuinely new merged or approved PR to the right repo, newest first,
- re-syncs the two "patches merged" / "issues reported" figures so they never
  drift from the list.

If anything changed it commits the updated `portfolio/index.html` as
**Pushkal-Gupta** and pushes, which triggers the Cloudflare redeploy. If nothing
changed it does nothing. All contributions are authored by Pushkal-Gupta.

## How it stays safe

The portfolio is hand-written, with curated one-line summaries for each PR. The
sync is therefore **surgical**, never a reformat:

- it edits the existing HTML in place (state flips and inserts only) — it never
  rewrites or reformats the file, so every hand-written blurb and title is kept;
- new PRs are added with their real GitHub title (you can reword later);
- after editing, it re-parses the file and **deep-compares** the result to the
  data it intended to produce; any mismatch aborts the run without writing;
- only merged/approved PRs are auto-added — drafts and plain-open PRs stay off
  the card until they progress.

## One-time setup

The Action needs two repository secrets (Settings → Secrets and variables →
Actions → New repository secret):

1. **`WEBDEV_PUSH_TOKEN`** — a GitHub token that can read PRs and push to the
   private `WebDev` repo. A fine-grained PAT scoped to `Pushkal-Gupta/WebDev`
   with **Contents: Read and write** is enough. Used both to read PR activity
   and to push the portfolio update.
2. **`GIT_AUTHOR_EMAIL`** — the email your commits should be authored with (your
   GitHub commit email). Kept as a secret so it is not published in this repo.
   If unset, commits fall back to `Pushkal-Gupta@users.noreply.github.com`.

Then trigger a first run from the **Actions** tab → *sync-portfolio* → *Run
workflow*. After that it runs itself on the schedule.

## Running it locally

```sh
GH_TOKEN=$(gh auth token) node sync-portfolio.mjs ../WebDev/portfolio/index.html --dry
```

`--dry` prints what would change without writing. Drop it to apply.

## What it tracks

Whatever repos appear in the portfolio's `OSS` array (currently apache/airflow,
vllm-project/vllm, n8n-io/n8n, lichess-org/lila). To track a new repo, add its
card to the portfolio once by hand — pg-bot keeps it current from then on.
