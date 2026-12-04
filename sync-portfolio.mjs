#!/usr/bin/env node
// pg-bot: keep the portfolio's open-source section in sync with Pushkal-Gupta's
// upstream PR activity. It edits the live index.html SURGICALLY -- it never
// reformats the hand-authored file. It only:
//   1) flips a PR's state (open/approved -> merged, etc.) in place,
//   2) appends genuinely new PRs (merged, approved, or open non-draft -- never
//      closed/rejected or still-draft) to the right repo card,
//   3) re-syncs the two hard-coded count figures (merged patches, issues).
// Every hand-written blurb and PR title is preserved. After editing it re-parses
// the result and deep-compares to the intended data; a mismatch aborts the write.
//
// Usage: node sync-portfolio.mjs <path/to/index.html> [--dry]
// Env:   GH_TOKEN (GitHub token), GITHUB_AUTHOR (default Pushkal-Gupta)
// No secrets live in this file.

import fs from 'node:fs';

const FILE = process.argv[2];
const DRY = process.argv.includes('--dry');
const AUTHOR = process.env.GITHUB_AUTHOR || 'Pushkal-Gupta';
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
if (!FILE) { console.error('usage: node sync-portfolio.mjs <index.html> [--dry]'); process.exit(2); }

const html0 = fs.readFileSync(FILE, 'utf8');
const OSS_RE = /var OSS = (\[[\s\S]*?\n {6}\]);/;
const parseOSS = (h) => { const m = h.match(OSS_RE); if (!m) throw new Error('OSS array not found'); return eval(m[1]); };
const OSS = parseOSS(html0);

const q = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';

// serialize ONE new PR (release-free; new PRs never carry a release badge yet) in
// the file's exact 14-space style, key order n, [closes], s, t.
function serNewPr(p) {
  const L = ['            {', `              n: ${p.n},`];
  if (p.closes !== undefined) L.push(`              closes: ${q(p.closes)},`);
  L.push(`              s: ${q(p.s)},`, `              t: ${q(p.t)},`, '            },');
  return L.join('\n');
}

// locate a repo's `prs: [ ... ]` body span within the html
function prsSpan(h, repo) {
  const at = h.indexOf(`repo: ${q(repo)},`);
  if (at < 0) throw new Error(`repo not found in html: ${repo}`);
  const open = h.indexOf('\n          prs: [\n', at);
  if (open < 0) throw new Error(`prs: [ not found for ${repo}`);
  const bodyStart = open + '\n          prs: [\n'.length;
  const close = h.indexOf('\n          ],\n', bodyStart);
  if (close < 0) throw new Error(`prs: ] not found for ${repo}`);
  return { bodyStart, bodyEnd: close + 1, insertAt: bodyStart };
}

// ---------- GitHub GraphQL ----------
async function ghGraphQL(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${TOKEN}`, 'Content-Type': 'application/json', 'User-Agent': 'pg-bot-portfolio-sync' },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GraphQL HTTP ${res.status}`);
  const j = await res.json();
  if (j.errors) throw new Error('GraphQL: ' + JSON.stringify(j.errors));
  return j.data;
}
const PR_QUERY = `query($q:String!,$cursor:String){
  search(query:$q, type:ISSUE, first:100, after:$cursor){
    pageInfo{ hasNextPage endCursor }
    nodes{ ... on PullRequest {
      number title merged reviewDecision state isDraft
      repository{ nameWithOwner }
      closingIssuesReferences(first:1){ nodes{ number } }
    } }
  }
}`;
async function fetchPrs(repo) {
  const out = new Map();
  let cursor = null;
  do {
    const d = await ghGraphQL(PR_QUERY, { q: `repo:${repo} author:${AUTHOR} type:pr`, cursor });
    for (const n of d.search.nodes) {
      if (!n || !n.number) continue;
      const s = n.merged ? 'merged' : (n.reviewDecision === 'APPROVED' ? 'approved' : 'open');
      const closes = n.closingIssuesReferences?.nodes?.[0]?.number;
      out.set(n.number, { s, title: n.title, closes: closes ? String(closes) : undefined, state: n.state, isDraft: n.isDraft });
    }
    cursor = d.search.pageInfo.hasNextPage ? d.search.pageInfo.endCursor : null;
  } while (cursor);
  return out;
}

// ---------- compute the plan: state flips + new PRs, per repo ----------
const changes = [];
const flips = [];   // {repo, n, from, to}
const adds = [];    // {repo, pr}
async function plan() {
  for (const o of OSS) {
    let live;
    try { live = await fetchPrs(o.repo); }
    catch (e) { console.error(`WARN ${o.repo}: ${e.message} -- leaving untouched`); continue; }
    const known = new Set(o.prs.map((p) => p.n));
    for (const p of o.prs) {
      const up = live.get(p.n);
      if (up && up.s !== p.s) { flips.push({ repo: o.repo, n: p.n, from: p.s, to: up.s }); changes.push(`${o.repo}#${p.n}: ${p.s} -> ${up.s}`); }
    }
    const fresh = [...live.entries()]
      .filter(([n, up]) => !known.has(n) && (
        up.s === 'merged' || up.s === 'approved' || (up.state === 'OPEN' && !up.isDraft)
      ))
      .sort((a, b) => a[0] - b[0]); // ascending so repeated unshift leaves newest first
    for (const [n, up] of fresh) {
      const pr = { n, s: up.s, t: up.title };
      if (up.closes) pr.closes = up.closes;
      adds.push({ repo: o.repo, pr });
      changes.push(`${o.repo}#${n}: NEW (${up.s}) ${up.title}`);
    }
  }
}

// ---------- apply edits surgically ----------
function applyFlips(h) {
  for (const f of flips) {
    const { bodyStart, bodyEnd } = prsSpan(h, f.repo);
    const span = h.slice(bodyStart, bodyEnd);
    const nIdx = span.indexOf(`\n              n: ${f.n},\n`);
    if (nIdx < 0) throw new Error(`flip: PR #${f.n} not found in ${f.repo}`);
    const sRel = span.indexOf(`\n              s: ${q(f.from)},`, nIdx);
    if (sRel < 0) throw new Error(`flip: state line for #${f.n} not found in ${f.repo}`);
    const abs = bodyStart + sRel;
    const oldLine = `\n              s: ${q(f.from)},`;
    const newLine = `\n              s: ${q(f.to)},`;
    h = h.slice(0, abs) + newLine + h.slice(abs + oldLine.length);
  }
  return h;
}
function applyAdds(h) {
  // group adds by repo, insert all at that repo's prs head (newest ends up first)
  const byRepo = new Map();
  for (const a of adds) { if (!byRepo.has(a.repo)) byRepo.set(a.repo, []); byRepo.get(a.repo).push(a.pr); }
  for (const [repo, prs] of byRepo) {
    const { insertAt } = prsSpan(h, repo);
    const ordered = [...prs].sort((a, b) => b.n - a.n); // newest first, matching the card convention
    const block = ordered.map(serNewPr).join('\n') + '\n';
    h = h.slice(0, insertAt) + block + h.slice(insertAt);
  }
  return h;
}
function applyCounts(h, data) {
  const merged = data.reduce((n, o) => n + o.prs.filter((p) => p.s === 'merged').length, 0);
  const issues = data.reduce((n, o) => n + (o.issues ? o.issues.raised : 0), 0);
  h = h.replace(/(<div class="stat-n" data-merged-count>)\d+(<\/div>)/, `$1${merged}$2`);
  h = h.replace(/(<span data-merged-count>)\d+(<\/span>)/, `$1${merged}$2`);
  h = h.replace(/(<span data-issues-count>)\d+(<\/span>)/, `$1${issues}$2`);
  return { h, merged, issues };
}

// expected data after edits (for the post-edit verification)
function expectedOSS() {
  const copy = JSON.parse(JSON.stringify(OSS));
  const byRepo = new Map(copy.map((o) => [o.repo, o]));
  for (const f of flips) byRepo.get(f.repo).prs.find((p) => p.n === f.n).s = f.to;
  for (const [repo, o] of byRepo) {
    const prs = adds.filter((a) => a.repo === repo).map((a) => a.pr).sort((a, b) => b.n - a.n);
    o.prs = [...prs, ...o.prs];
  }
  return copy;
}
// canonical (key-order-insensitive) deep compare: the serialized PR objects use
// the file's key order (n, closes, s, t) while the intended objects are built in
// a different order, so a raw JSON.stringify would mismatch on identical data.
const canon = (x) => Array.isArray(x) ? x.map(canon)
  : (x && typeof x === 'object')
    ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])]))
    : x;
const eq = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

(async () => {
  if (!TOKEN) { console.error('no GH_TOKEN/GITHUB_TOKEN set'); process.exit(DRY ? 0 : 2); }
  await plan();
  if (!changes.length) { console.log('no change'); return; }
  const expected = expectedOSS();
  let h = html0;
  h = applyFlips(h);
  h = applyAdds(h);
  // safety net: the edited array must parse to exactly the data we intended...
  const got = parseOSS(h);
  if (!eq(got, expected)) { console.error('ABORT: post-edit OSS does not match intended data'); process.exit(3); }
  // ...then sync the hard-coded counts off that same intended data
  const c = applyCounts(h, expected); h = c.h;
  console.log(`CHANGES (${changes.length}): merged now ${c.merged}, issues ${c.issues}`);
  for (const line of changes) console.log('  ' + line);
  if (DRY) { console.log('(dry run -- not writing)'); return; }
  fs.writeFileSync(FILE, h);
  console.log('wrote ' + FILE);
})();
