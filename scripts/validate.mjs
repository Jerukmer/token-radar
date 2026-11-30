// Local stand-in for the competition gate: the same seven rows, checked on out/ before submitting.
//
//   node scripts/validate.mjs [out-dir]
//
// It reads the sealed snapshot from the kit (--snapshot or the default path), rebuilds the dossier
// with the vendored library, and prints one line per gate row. Exit 1 when any row fails.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildDossier } from '../vendor/makefun-board.ts';

const args = process.argv.slice(2);
const out = resolve(args[0] ?? 'out');
const snapshotPath = resolve(args[1] ?? join('..', 'token-radar-01-kit', 'input', 'snapshot.json'));
const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
const slugs = new Set(snapshot.protocols.map((p) => p.slug));
const watchlist = snapshot.watchlist;

const fails = [];
const ok = (name, detail) => console.log(`  PASS  ${name.padEnd(18)} ${detail}`);
const bad = (name, detail) => {
  fails.push(name);
  console.log(`  FAIL  ${name.padEnd(18)} ${detail}`);
};

// ---------------------------------------------------------------- dashboard_files
{
  const dir = join(out, 'dashboard');
  const files = readdirSync(dir).filter((n) => statSync(join(dir, n)).isFile());
  const bytes = files.reduce((n, f) => n + statSync(join(dir, f)).size, 0);
  const namesOk = files.every((n) => /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(n));
  const hasHtml = files.includes('index.html');
  const hasCss = files.some((f) => f.endsWith('.css'));
  const hasJs = files.some((f) => f.endsWith('.js'));
  let network = null;
  for (const f of files) {
    if (!/\.(html|css|js|mjs)$/.test(f)) continue;
    const text = readFileSync(join(dir, f), 'utf8');
    if (/https?:\/\//i.test(text)) network = f;
  }
  if (!hasHtml) bad('dashboard_files', 'no index.html');
  else if (!hasCss || !hasJs) bad('dashboard_files', 'needs one .css and one .js');
  else if (!namesOk) bad('dashboard_files', 'a file name is not plain');
  else if (files.length > 400) bad('dashboard_files', `${files.length} files`);
  else if (bytes > 4 * 1024 * 1024) bad('dashboard_files', `${bytes} bytes`);
  else if (network !== null) bad('dashboard_files', `${network} names an http(s) address`);
  else ok('dashboard_files', `${files.length} files, ${bytes} bytes, no network address`);
}

// ---------------------------------------------------------------- board_file / sorted / coverage / steps
const board = JSON.parse(readFileSync(join(out, 'board.json'), 'utf8'));
const rows = Array.isArray(board) ? board : board.rows;
{
  const issues = [];
  if (!Array.isArray(rows)) issues.push('no rows array');
  else {
    if (rows.length < 100 || rows.length > 4000) issues.push(`${rows.length} rows`);
    const seen = new Set();
    for (const r of rows) {
      if (!slugs.has(r.slug)) issues.push(`invented slug ${r.slug}`);
      if (typeof r.name !== 'string' || r.name.length === 0) issues.push(`${r.slug} has no name`);
      if (!Number.isSafeInteger(r.rank) || r.rank <= 0) issues.push(`${r.slug} rank ${r.rank}`);
      if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) issues.push(`${r.slug} value ${r.implied_value_usd}`);
      if (r.implied_value_usd > 100_000_000_000_000) issues.push(`${r.slug} value over 1e14`);
      if (seen.has(r.slug)) issues.push(`duplicate ${r.slug}`);
      seen.add(r.slug);
    }
    if (issues.length === 0) ok('board_file', `${rows.length} rows, every slug in the snapshot`);
    else bad('board_file', issues.slice(0, 3).join('; '));
  }
}
{
  const ranks = rows.map((r) => r.rank).sort((a, b) => a - b);
  let issue = null;
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) { issue = `rank ${i + 1} is ${ranks[i]}`; break; }
  if (issue === null) {
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].implied_value_usd > rows[i - 1].implied_value_usd) { issue = `row ${i + 1} rises`; break; }
    }
  }
  if (issue === null && rows.length >= 2 && rows[0].implied_value_usd === rows[rows.length - 1].implied_value_usd) issue = 'every value is equal';
  if (issue === null) ok('sorted_by_value', `ranks 1..${rows.length}, non-increasing`);
  else bad('sorted_by_value', issue);
}
{
  const have = new Set(rows.map((r) => r.slug));
  const missing = watchlist.filter((s) => !have.has(s));
  if (missing.length === 0) ok('coverage', `${watchlist.length}/${watchlist.length} watchlist slugs`);
  else bad('coverage', `missing ${missing.slice(0, 4).join(', ')}`);
}
{
  let issue = null;
  for (const r of rows) {
    if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) { issue = `${r.slug}: ${r.farm_steps?.length} steps`; break; }
    for (const step of r.farm_steps) {
      const t = String(step).trim();
      if (t.length < 20 || t.length > 600) { issue = `${r.slug}: step of ${t.length} chars`; break; }
    }
    if (issue !== null) break;
  }
  if (issue === null) ok('farm_steps', 'every row has 3-12 steps, each 20-600 chars');
  else bad('farm_steps', issue);
}

// ---------------------------------------------------------------- screenshots
{
  const dir = join(out, 'screenshots');
  const names = readdirSync(dir).filter((n) => !n.startsWith('.')).sort();
  const issues = [];
  if (names.length < 3 || names.length > 4) issues.push(`${names.length} images`);
  for (const n of names) {
    const p = join(dir, n);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(n)) issues.push(`${n}: bad name`);
    const st = statSync(p);
    if (st.size > 512 * 1024) issues.push(`${n}: ${st.size} bytes`);
    const b = readFileSync(p);
    const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
    const jpg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    if (!png && !jpg) { issues.push(`${n}: not PNG/JPEG`); continue; }
    if (png) {
      const w = b.readUInt32BE(16);
      const h = b.readUInt32BE(20);
      const long = Math.max(w, h);
      const short = Math.min(w, h);
      if (long > 1440) issues.push(`${n}: long side ${long}`);
      if (short < 800) issues.push(`${n}: short side ${short}`);
      console.log(`        ${n.padEnd(20)} ${w}x${h}, ${st.size} bytes`);
    }
  }
  if (issues.length === 0) ok('screenshots', `${names.length} whole images within their limits`);
  else bad('screenshots', issues.slice(0, 4).join('; '));
}

// ---------------------------------------------------------------- dossier_matches
{
  const caps = { text_max_bytes: 65_536, screenshots: { max: 4, max_bytes: 524_288 }, dashboard: { max_files: 400, max_bytes: 4_194_304 } };
  const expected = Buffer.from(buildDossier(out, caps));
  const actual = readFileSync(join(out, 'dossier.json'));
  if (Buffer.compare(expected, actual) === 0) {
    const doc = JSON.parse(actual.toString('utf8'));
    const textBytes = Buffer.byteLength(doc.text, 'utf8');
    const cut = doc.text.includes('[Cut at');
    ok('dossier_matches', `${actual.length} bytes, text ${textBytes} bytes${cut ? ' (CUT)' : ', no cut'}`);
    if (cut) bad('dossier_text', 'the source text was cut: shrink dashboard/ to show it whole');
  } else {
    bad('dossier_matches', 'dossier.json differs from buildDossier(out)');
  }
}

console.log(fails.length === 0 ? '\nAll gate rows pass.' : `\n${fails.length} gate row(s) fail: ${fails.join(', ')}`);
process.exit(fails.length === 0 ? 0 : 1);
