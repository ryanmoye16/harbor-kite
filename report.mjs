// A one-shot report. No account, key, dependencies, or game writes.
import { pathToFileURL } from 'node:url';

const root = 'https://api.battle.training/api/';
export async function readJSON(path) {
  const res = await fetch(root + path, {redirect:'error', signal: AbortSignal.timeout(15000)});
  if (!res.ok) throw new Error('Arena responded with HTTP ' + res.status);
  return res.json();
}

export async function recentSets(bot, limit, get = readJSON) {
  const sets = new Map();
  const cursors = new Set();
  let before;
  for (let page = 0; page < Math.ceil(limit / 50) + 1; page++) {
    const q = new URLSearchParams({bot, ladder: 'public', limit: '50'});
    if (before) q.set('before', before);
    const reply = await get('matches?' + q);
    if (!Array.isArray(reply.matches)) throw new Error('Missing match list');
    for (const m of reply.matches) {
      if (m.ladder !== 'public' || m.status !== 'done' || !m.id) continue;
      if (m.a?.bot !== bot && m.b?.bot !== bot) continue;
      if (![0,1,null].includes(m.winner)) continue;
      sets.set(m.id, m);
      if (sets.size === limit) return [...sets.values()];
    }
    before = reply.next_before;
    if (!before || cursors.has(before)) break;
    cursors.add(before);
  }
  return [...sets.values()];
}

export function summarize(bot, matches) {
  const record = {won: 0, lost: 0, tied: 0, halves: 0, sample: matches.length, opponents: 0};
  const opponents = new Set();
  for (const m of matches) {
    const us = m.a.bot === bot ? 0 : 1;
    opponents.add(us ? m.a.bot : m.b.bot);
    // The server already normalizes the second game to the set order.
    // Use the set's winner, not the last game's side or the score sum.
    if (m.winner === null) record.tied++;
    else if (m.winner === us) record.won++;
    else record.lost++;
    record.halves += m.games?.length ?? 0;
  }
  record.opponents = opponents.size;
  return record;
}

export async function report(bot='harbor-kite', count=100, get=readJSON) {
  if (!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(bot) || !Number.isInteger(count) || count<1 || count>250)
    throw new Error('Usage: node report.mjs [bot-name] [1..250]');
  const stats = async name => {
    const data = await get('bots/' + name);
    const active = data.versions?.find(v=>v.active);
    if (!active || data.name!==name || data.theater!=='armor')
      throw new Error('Expected an active Armor version for ' + name);
    return {bot:name, version:active.label, sets:active.games, rating:active.rating};
  };
  const [active, house, matches] = await Promise.all([
    stats(bot), stats('house-starter'), recentSets(bot,count,get)
  ]);
  const margin = [active.rating,house.rating].every(Number.isFinite)
    ? active.rating - house.rating : null;
  const replay = matches.find(m=>/^[a-zA-Z0-9_-]+$/.test(m.id));
  return {
    checked: new Date().toISOString(),
    source: 'battle.training, CC BY 4.0 (https://battle.training/data)',
    active, house, ratingDifference: margin,
    recentPublicSetsAcrossVersions: summarize(bot,matches),
    latestReplay: replay ? 'https://battle.training/watch?match='+replay.id : null
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await report(process.argv[2], Number(process.argv[3] ?? 100));
    console.log(JSON.stringify(result, null, 2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
