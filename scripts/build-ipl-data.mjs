#!/usr/bin/env node
/**
 * Builds the app's player pool and franchise records from Cricsheet data.
 *
 *   node scripts/build-ipl-data.mjs <cricsheetDir> <outDir> [poolSize] [activeSeasons]
 *
 * activeSeasons (default 3): only players who appeared in one of the latest
 * N IPL seasons are eligible, so the pool has no retired players.
 *
 * <cricsheetDir> must contain: ipl/*.json, t20i/*.json, people.csv, names.csv
 * (from https://cricsheet.org/downloads/ and /register/). Data © Cricsheet,
 * licensed ODC-BY 1.0.
 *
 * Outputs <outDir>/players.json and <outDir>/franchises.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [, , srcDir, outDir, poolArg, activeArg] = process.argv;
if (!srcDir || !outDir) {
  console.error('Usage: node scripts/build-ipl-data.mjs <cricsheetDir> <outDir> [poolSize] [activeSeasons]');
  process.exit(1);
}
const POOL_SIZE = Number(poolArg ?? 500);
const ACTIVE_SEASONS = Number(activeArg ?? 3);
const here = path.dirname(fileURLToPath(import.meta.url));
const curated = JSON.parse(fs.readFileSync(path.join(here, 'curated-players.json'), 'utf8'));

// ---------- helpers ----------

const FRANCHISE = {
  'Chennai Super Kings': 'csk',
  'Mumbai Indians': 'mi',
  'Royal Challengers Bangalore': 'rcb',
  'Royal Challengers Bengaluru': 'rcb',
  'Kolkata Knight Riders': 'kkr',
  'Sunrisers Hyderabad': 'srh',
  'Rajasthan Royals': 'rr',
  'Gujarat Titans': 'gt',
  'Delhi Daredevils': 'dc',
  'Delhi Capitals': 'dc',
  'Kings XI Punjab': 'pbks',
  'Punjab Kings': 'pbks',
  'Lucknow Super Giants': 'lsg',
};
const BOWLER_WICKETS = new Set(['bowled', 'caught', 'lbw', 'stumped', 'caught and bowled', 'hit wicket']);
const NOT_OUT_KINDS = new Set(['retired hurt', 'retired not out']);

const readJsonDir = (dir) =>
  fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ id: f.replace('.json', ''), data: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) }));

function readCsv(file) {
  const [header, ...lines] = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
  const cols = header.split(',');
  return lines.map((line) => {
    const cells = line.split(',');
    return Object.fromEntries(cols.map((c, i) => [c, cells[i] ?? '']));
  });
}

const slugify = (s) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

// ---------- registers ----------

const people = new Map(readCsv(path.join(srcDir, 'people.csv')).map((r) => [r.identifier, r.name]));
const variants = new Map();
for (const r of readCsv(path.join(srcDir, 'names.csv'))) {
  if (!variants.has(r.identifier)) variants.set(r.identifier, []);
  variants.get(r.identifier).push(r.name);
}
/** A "full" name has a spelled-out first name, e.g. "Virat Kohli" not "V Kohli". */
const isFullName = (n) => /\s/.test(n) && /^[A-Z][a-z]{2,}/.test(n);

// ---------- nationality from T20 internationals ----------

const countryCounts = new Map();
for (const { data } of readJsonDir(path.join(srcDir, 't20i'))) {
  const reg = data.info.registry?.people ?? {};
  for (const [team, names] of Object.entries(data.info.players ?? {})) {
    for (const n of names) {
      const id = reg[n];
      if (!id) continue;
      const m = countryCounts.get(id) ?? new Map();
      m.set(team, (m.get(team) ?? 0) + 1);
      countryCounts.set(id, m);
    }
  }
}
const countryOf = (id) => {
  const m = countryCounts.get(id);
  if (!m) return null;
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0][0];
};

// ---------- IPL aggregation ----------

const players = new Map(); // id -> { names:Set, seasons: Map<year, S>, stumpings: Map<year,n> }
const emptySeason = () => ({
  m: 0, team: null,
  inns: 0, runs: 0, balls: 0, outs: 0, fours: 0, sixes: 0, fifties: 0, hundreds: 0, hs: 0,
  bowlInns: 0, ballsB: 0, runsC: 0, wkts: 0, stumpings: 0,
});
function season(id, year) {
  let p = players.get(id);
  if (!p) players.set(id, (p = { names: new Set(), seasons: new Map() }));
  let s = p.seasons.get(year);
  if (!s) p.seasons.set(year, (s = emptySeason()));
  return s;
}

const franchise = {}; // code -> { seasons: { year: {m,w,l,nr,playoffs,champion} } }
const fSeason = (code, year) => {
  franchise[code] ??= { seasons: {} };
  return (franchise[code].seasons[year] ??= { m: 0, w: 0, l: 0, nr: 0, playoffs: false, champion: false });
};
const lastMatchOfYear = new Map(); // year -> {date, info}
const finalsFound = new Set();

const ipl = readJsonDir(path.join(srcDir, 'ipl'));
for (const { id: matchId, data } of ipl) {
  const info = data.info;
  const year = Number(info.dates[0].slice(0, 4));
  const reg = info.registry?.people ?? {};
  const idOf = (n) => reg[n] ?? `name:${n}`;

  // Appearances
  for (const [team, names] of Object.entries(info.players ?? {})) {
    for (const n of names) {
      const pid = idOf(n);
      const s = season(pid, year);
      s.m++;
      s.team = FRANCHISE[team] ?? team;
      players.get(pid).names.add(n);
    }
  }

  // Team results
  const codes = info.teams.map((t) => FRANCHISE[t]);
  const stage = info.event?.stage ?? '';
  const isPlayoff = /final|qualifier|eliminator|semi/i.test(stage);
  const winner = info.outcome?.winner ?? info.outcome?.eliminator;
  info.teams.forEach((t, i) => {
    const code = codes[i];
    if (!code) return;
    const fs_ = fSeason(code, year);
    fs_.m++;
    if (isPlayoff) fs_.playoffs = true;
    if (!winner) fs_.nr++;
    else if (winner === t) fs_.w++;
    else fs_.l++;
  });
  if (/^final$/i.test(stage) && winner && FRANCHISE[winner]) {
    fSeason(FRANCHISE[winner], year).champion = true;
    finalsFound.add(year);
  }
  const prev = lastMatchOfYear.get(year);
  if (!prev || info.dates[0] > prev.date) lastMatchOfYear.set(year, { date: info.dates[0], winner });

  // Ball by ball
  data.innings.forEach((inn, innIdx) => {
    if (inn.super_over) return;
    const key = `${matchId}|${innIdx}`;
    const innRuns = new Map(); // batter id -> runs this innings
    const batted = new Set();
    const bowled = new Set();
    for (const over of inn.overs ?? []) {
      for (const d of over.deliveries) {
        const bat = idOf(d.batter);
        const ns = idOf(d.non_striker);
        const bowl = idOf(d.bowler);
        batted.add(bat);
        batted.add(ns);
        bowled.add(bowl);
        const wide = d.extras?.wides ?? 0;
        const noball = d.extras?.noballs ?? 0;
        const bs = season(bat, year);
        if (!wide) bs.balls++;
        bs.runs += d.runs.batter;
        if (d.runs.batter === 4 && !d.runs.non_boundary) bs.fours++;
        if (d.runs.batter === 6) bs.sixes++;
        innRuns.set(bat, (innRuns.get(bat) ?? 0) + d.runs.batter);

        const bw = season(bowl, year);
        if (!wide && !noball) bw.ballsB++;
        bw.runsC += d.runs.batter + wide + noball;

        for (const w of d.wickets ?? []) {
          const out = idOf(w.player_out);
          batted.add(out);
          if (!NOT_OUT_KINDS.has(w.kind)) season(out, year).outs++;
          if (BOWLER_WICKETS.has(w.kind)) bw.wkts++;
          if (w.kind === 'stumped' && w.fielders?.[0]?.name) season(idOf(w.fielders[0].name), year).stumpings++;
        }
      }
    }
    for (const pid of batted) {
      const s = season(pid, year);
      s.inns++;
      const r = innRuns.get(pid) ?? 0;
      if (r >= 100) s.hundreds++;
      else if (r >= 50) s.fifties++;
      s.hs = Math.max(s.hs, r);
    }
    for (const pid of bowled) season(pid, year).bowlInns++;
    void key;
  });
}

// Seasons without a stage-tagged final: the season's last match decides the title.
for (const [year, { winner }] of lastMatchOfYear) {
  if (finalsFound.has(year) || !winner || !FRANCHISE[winner]) continue;
  fSeason(FRANCHISE[winner], year).champion = true;
}

const allYears = [...new Set(ipl.map((m) => Number(m.data.info.dates[0].slice(0, 4))))].sort();
const LATEST = allYears[allYears.length - 1];
/**
 * Recency weights: the latest season counts most. Older seasons (back ten
 * years) carry a small weight so the pool can reach 500 with recently
 * retired players, whose ratings then reflect their last IPL years.
 */
const weightFor = (year) =>
  ({ 0: 1, 1: 0.85, 2: 0.7, 3: 0.5, 4: 0.35, 5: 0.2, 6: 0.1, 7: 0.06, 8: 0.05, 9: 0.04, 10: 0.03 })[LATEST - year] ?? 0;

// ---------- per-player summaries ----------

function displayName(id, matchNames, curatedName) {
  if (curatedName) return curatedName;
  const vs = variants.get(id) ?? [];
  const full = vs.filter(isFullName);
  if (full.length) return full.sort((a, b) => a.length - b.length)[0];
  const fullMatch = [...matchNames].find(isFullName);
  return fullMatch ?? people.get(id) ?? [...matchNames][0];
}

let summaries = [];
for (const [id, p] of players) {
  if (id.startsWith('name:')) continue;
  const w = { m: 0, inns: 0, runs: 0, balls: 0, outs: 0, bowlInns: 0, ballsB: 0, runsC: 0, wkts: 0 };
  const career = { m: 0, inns: 0, runs: 0, balls: 0, outs: 0, fifties: 0, hundreds: 0, hs: 0, ballsB: 0, runsC: 0, wkts: 0, stumpings: 0 };
  let recentStumpings = 0;
  let lastYear = 0;
  for (const [year, s] of p.seasons) {
    const k = weightFor(year);
    for (const f of Object.keys(w)) w[f] += k * s[f];
    for (const f of ['m', 'inns', 'runs', 'balls', 'outs', 'fifties', 'hundreds', 'ballsB', 'runsC', 'wkts', 'stumpings']) career[f] += s[f];
    career.hs = Math.max(career.hs, s.hs);
    if (year >= LATEST - 4) recentStumpings += s.stumpings;
    if (s.m > 0) lastYear = Math.max(lastYear, year);
  }
  if (w.m === 0) continue; // nothing in the recency window
  summaries.push({ id, p, w, career, recentStumpings, lastYear });
}

// Active players only: ratings are percentiles within this group.
const FIRST_ACTIVE = LATEST - ACTIVE_SEASONS + 1;
const retiredIds = new Set(summaries.filter((s) => s.lastYear < FIRST_ACTIVE).map((s) => s.id));
summaries = summaries.filter((s) => s.lastYear >= FIRST_ACTIVE);

// ---------- ratings (percentiles within the candidate pool) ----------

function percentileRanker(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return (v) => {
    let lo = 0, hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < v) lo = mid + 1;
      else hi = mid;
    }
    return sorted.length > 1 ? lo / (sorted.length - 1) : 0.5;
  };
}

// Shrink small samples towards ordinary numbers so one good game doesn't make a star.
for (const s of summaries) {
  const { w } = s;
  s.batSR = ((w.runs + 60 * 1.2) / (w.balls + 60)) * 100;
  s.batAvg = (w.runs + 2 * 18) / (w.outs + 2);
  s.batRPI = (w.runs + 2 * 12) / (w.inns + 2);
  s.bowlEcon = ((w.runsC + 60 * (8.6 / 6)) / (w.ballsB + 60)) * 6;
  s.bowlSR = (w.ballsB + 3 * 22) / (w.wkts + 3);
  s.bowlWPM = (w.wkts + 0.5) / (w.bowlInns + 2);
}
const batQualified = summaries.filter((s) => s.w.balls >= 40);
const bowlQualified = summaries.filter((s) => s.w.ballsB >= 60);
const pSR = percentileRanker(batQualified.map((s) => s.batSR));
const pAvg = percentileRanker(batQualified.map((s) => s.batAvg));
const pRPI = percentileRanker(batQualified.map((s) => s.batRPI));
const pEcon = percentileRanker(bowlQualified.map((s) => -s.bowlEcon));
const pBSR = percentileRanker(bowlQualified.map((s) => -s.bowlSR));
const pWPM = percentileRanker(bowlQualified.map((s) => s.bowlWPM));

for (const s of summaries) {
  s.batScore = 0.45 * pSR(s.batSR) + 0.3 * pAvg(s.batAvg) + 0.25 * pRPI(s.batRPI);
  s.bowlScore = 0.45 * pEcon(-s.bowlEcon) + 0.3 * pBSR(-s.bowlSR) + 0.25 * pWPM(s.bowlWPM);
}
const pBat = percentileRanker(batQualified.map((s) => s.batScore));
const pBowl = percentileRanker(bowlQualified.map((s) => s.bowlScore));
for (const s of summaries) {
  // Qualified players spread over 40–97; thin samples are capped by how much they've played.
  const batConf = Math.min(1, s.w.balls / 40);
  const bowlConf = Math.min(1, s.w.ballsB / 60);
  s.batting = Math.round(batConf >= 1 ? 40 + 57 * pBat(s.batScore) : 10 + 40 * batConf * pBat(s.batScore));
  s.bowling = Math.round(bowlConf >= 1 ? 40 + 57 * pBowl(s.bowlScore) : 5 + 40 * bowlConf * pBowl(s.bowlScore));
}

// ---------- curated overrides (keeps demo-room ids, roles and countries) ----------

const byFullName = new Map();
for (const s of summaries) {
  for (const v of [...(variants.get(s.id) ?? []), ...s.p.names, people.get(s.id) ?? '']) {
    const k = v.toLowerCase();
    if (!byFullName.has(k)) byFullName.set(k, new Set());
    byFullName.get(k).add(s.id);
  }
}
/** Players whose register name doesn't resemble their common name. */
const ALIASES = {
  'Sai Sudharsan': 'B Sai Sudharsan',
  'Kamindu Mendis': 'PHKD Mendis',
  'Varun Chakaravarthy': 'CV Varun',
  'Prasidh Krishna': 'M Prasidh Krishna',
  'Sai Kishore': 'R Sai Kishore',
  'Finn Allen': 'FH Allen',
};
const curatedById = new Map();
const unmatched = [];
for (const c of curated) {
  let ids = [...(byFullName.get((ALIASES[c.name] ?? c.name).toLowerCase()) ?? [])];
  if (ids.length !== 1) {
    // Fall back to "first initial + surname" (e.g. "Phil Salt" ~ "PD Salt").
    const parts = c.name.split(' ');
    const surname = parts[parts.length - 1].toLowerCase();
    const initial = parts[0][0].toLowerCase();
    ids = summaries
      .filter((s) => {
        const n = (people.get(s.id) ?? '').toLowerCase().split(' ');
        return n[n.length - 1] === surname && n[0][0] === initial;
      })
      .map((s) => s.id);
  }
  if (ids.length === 1) curatedById.set(ids[0], c);
  else unmatched.push(c.name);
}
// Curated players missing because they haven't played since FIRST_ACTIVE.
const inactiveCurated = unmatched.filter((name) => {
  const target = (ALIASES[name] ?? name).toLowerCase();
  return [...retiredIds].some((id) => [...(variants.get(id) ?? []), people.get(id) ?? ''].some((v) => v.toLowerCase() === target));
});

// ---------- roles, nationality, selection ----------

for (const s of summaries) {
  const c = curatedById.get(s.id);
  const country = c?.country ?? countryOf(s.id) ?? 'India';
  s.country = country;
  s.isOverseas = country !== 'India';
  const ballsBowledPerMatch = s.w.ballsB / s.w.m;
  const ballsFacedPerMatch = s.w.balls / s.w.m;
  if (c) s.role = c.role;
  else if (s.recentStumpings >= 1 || s.career.stumpings >= 3) s.role = 'WK';
  else if (ballsBowledPerMatch >= 12 && ballsFacedPerMatch >= 7 && s.batting >= 55) s.role = 'AR';
  else if (ballsBowledPerMatch >= 9) s.role = 'BOWL';
  else s.role = 'BAT';
  s.involvement = [...s.p.seasons].reduce((sum, [y, x]) => sum + weightFor(y) * x.m, 0);
}

const chosen = [
  ...summaries.filter((s) => curatedById.has(s.id)),
  ...summaries.filter((s) => !curatedById.has(s.id)).sort((a, b) => b.involvement - a.involvement),
].slice(0, POOL_SIZE);

const usedIds = new Set();
const seasonLine = (x, year) => ({
  year,
  team: x.team,
  m: x.m,
  runs: x.runs,
  sr: x.balls ? round((x.runs / x.balls) * 100, 1) : 0,
  avg: x.outs ? round(x.runs / x.outs, 1) : x.runs,
  wkts: x.wkts,
  econ: x.ballsB ? round((x.runsC / x.ballsB) * 6, 2) : 0,
});

const outPlayers = chosen.map((s) => {
  const c = curatedById.get(s.id);
  const name = displayName(s.id, s.p.names, c?.name);
  let pid = c?.id ?? slugify(name);
  while (usedIds.has(pid)) pid += '-2';
  usedIds.add(pid);
  const last = s.p.seasons.get(s.lastYear);
  const k = s.career;
  return {
    id: pid,
    cricsheetId: s.id,
    name,
    role: s.role,
    country: s.country,
    isOverseas: s.isOverseas,
    batting: s.batting,
    bowling: s.bowling,
    stats: {
      career: {
        m: k.m,
        runs: k.runs,
        sr: k.balls ? round((k.runs / k.balls) * 100, 1) : 0,
        avg: k.outs ? round(k.runs / k.outs, 1) : k.runs,
        hs: k.hs,
        fifties: k.fifties,
        hundreds: k.hundreds,
        wkts: k.wkts,
        econ: k.ballsB ? round((k.runsC / k.ballsB) * 6, 2) : 0,
        stumpings: k.stumpings,
      },
      last: seasonLine(last, s.lastYear),
    },
  };
});

// ---------- franchise records ----------

const outFranchises = {};
for (const [code, f] of Object.entries(franchise)) {
  const years = Object.keys(f.seasons).map(Number).sort();
  const t = years.reduce((a, y) => {
    const s = f.seasons[y];
    return { m: a.m + s.m, w: a.w + s.w, l: a.l + s.l, nr: a.nr + s.nr };
  }, { m: 0, w: 0, l: 0, nr: 0 });
  const recent = years.filter((y) => y >= LATEST - 2);
  const r = recent.reduce((a, y) => ({ w: a.w + f.seasons[y].w, l: a.l + f.seasons[y].l }), { w: 0, l: 0 });
  outFranchises[code] = {
    matches: t.m,
    wins: t.w,
    losses: t.l,
    noResult: t.nr,
    winPct: round((t.w / Math.max(1, t.w + t.l)) * 100, 1),
    titles: years.filter((y) => f.seasons[y].champion),
    playoffSeasons: years.filter((y) => f.seasons[y].playoffs).length,
    seasonsPlayed: years.length,
    recentWinPct: round((r.w / Math.max(1, r.w + r.l)) * 100, 1),
    lastSeason: { year: LATEST, ...(f.seasons[LATEST] ?? { m: 0, w: 0, l: 0, nr: 0, playoffs: false, champion: false }) },
  };
}

fs.mkdirSync(outDir, { recursive: true });
const meta = {
  source: 'Cricsheet (cricsheet.org), ODC-BY 1.0',
  generatedAt: new Date().toISOString(),
  seasons: [allYears[0], LATEST],
  activeFrom: FIRST_ACTIVE,
  matches: ipl.length,
};
fs.writeFileSync(path.join(outDir, 'players.json'), JSON.stringify({ meta, players: outPlayers }));
fs.writeFileSync(path.join(outDir, 'franchises.json'), JSON.stringify({ meta, franchises: outFranchises }, null, 1));

// ---------- report ----------
const roles = outPlayers.reduce((a, p) => ((a[p.role] = (a[p.role] ?? 0) + 1), a), {});
console.log(`IPL matches ${ipl.length}, seasons ${allYears[0]}–${LATEST}, candidates ${summaries.length}`);
console.log(`pool ${outPlayers.length}: ${JSON.stringify(roles)}, overseas ${outPlayers.filter((p) => p.isOverseas).length}`);
console.log(`active players (played ${FIRST_ACTIVE}–${LATEST}): ${summaries.length}`);
console.log(`curated matched ${curatedById.size}/${curated.length}`);
console.log(`  inactive since ${FIRST_ACTIVE - 1} or earlier: ${inactiveCurated.join(', ') || 'none'}`);
const otherUnmatched = unmatched.filter((n) => !inactiveCurated.includes(n));
console.log(`  unmatched for other reasons: ${otherUnmatched.join(', ') || 'none'}`);
for (const [code, f] of Object.entries(outFranchises))
  console.log(`  ${code.padEnd(5)} ${f.wins}-${f.losses} (${f.winPct}%) titles ${f.titles.join(',') || '-'}`);
const top = (key) => [...outPlayers].sort((a, b) => b[key] - a[key]).slice(0, 8).map((p) => `${p.name} ${p[key]}`).join(', ');
console.log('top batting:', top('batting'));
console.log('top bowling:', top('bowling'));

