// Measure a pair of public Armor ladder snapshots, with no network or account writes.
// Source: battle.training, https://battle.training/data (CC BY 4.0). See README.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { deepStrictEqual } from 'node:assert';

const hour = 3_600_000;
const bins = [0, 40, 60, 80, 100, 200];
function bin(games) {
  return bins.findLast(n => games >= n);
}
function index(snapshot) {
  if (!Array.isArray(snapshot.entries) || !Number.isSafeInteger(snapshot.updated_at)) throw Error('Invalid snapshot');
  const byName = new Map();
  for (const row of snapshot.entries) {
    if (!row.bot || !row.version || typeof row.bot !== 'string' || typeof row.version !== 'string'
        || byName.has(row.bot)) throw Error('Expected unique bot names and a version label');
    if (![row.games, row.wins, row.losses, row.draws, row.joined].every(x => Number.isSafeInteger(x) && x >= 0)
        || row.games !== row.wins + row.losses + row.draws || row.joined > snapshot.updated_at) {
      throw Error('Inconsistent set counts or join time');
    }
    byName.set(row.bot,row);
  }
  return byName;
}
export function aggregate(before, after) {
  const old = index(before), current = index(after);
  const elapsedMs = after.updated_at - before.updated_at;
  if (elapsedMs <= 0) throw Error('Supply snapshots oldest first');
  const deltas = Object.fromEntries(bins.map(n => [n,{}]));
  let changed = 0, missing = 0, same = 0;
  for (const a of old.values()) {
    const b = current.get(a.bot);
    if (!b) { missing++; continue; }
    if (a.version !== b.version || a.joined !== b.joined) { changed++; continue; }
    const delta = b.games - a.games;
    if (delta < 0) throw Error('Set count decreased with unchanged label');
    const group = deltas[bin(a.games)];
    group[delta] = (group[delta] ?? 0) + 1;
    same++;
  }
  const under96 = [...current.values()].filter(v => after.updated_at - v.joined < 96 * hour);
  return {
    start: new Date(before.updated_at).toISOString(), end: new Date(after.updated_at).toISOString(),
    rowsBefore: old.size, rowsAfter: current.size, same, changed, missing,
    secondSnapshotUnder96h: {
      rows: under96.length, atLeast100: under96.filter(v => v.games >= 100).length,
      maxSets: under96.length ? Math.max(...under96.map(v => v.games)) : null
    },
    deltas
  };
}
export function summary(report) {
  const sampleHours = (Date.parse(report.end) - Date.parse(report.start)) / hour;
  const rows = [];
  for (const [start, frequencies] of Object.entries(report.deltas)) {
    const values = Object.entries(frequencies).flatMap(([n, times]) => Array(times).fill(Number(n))).sort((a,b) => a-b);
    if (!values.length) continue;
    const median = (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2;
    rows.push({from: Number(start), n: values.length, min: values[0], median, max: values.at(-1),
      medianSetsPerHour: +(median / sampleHours).toFixed(3)});
  }
  return rows;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = file => JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  const files = process.argv.slice(2);
  if (files.length !== 0 && files.length !== 2) throw Error('Usage: node pace.mjs [early.json late.json]');
  const report = files.length === 2 ? aggregate(...files.map(read)) : read(new URL('2026-12-21.json',import.meta.url));
  const groups = summary(report);
  deepStrictEqual(groups.reduce((n,r) => n+r.n,0), report.same);
  deepStrictEqual(report.same + report.changed + report.missing, report.rowsBefore);
  console.log(JSON.stringify({report,groups}, null, 2));
}
