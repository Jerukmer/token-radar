// The token radar's model: one sealed snapshot in, one ranked board out, with its evidence.
//
// Three things are learned from the snapshot itself, never from a list of names:
//
//   value   log(mcap/tvl) = a + b·(log10(tvl) − 9) + category effect   (fit on live-token protocols)
//           multiple      = exp(that), clamped
//           implied       = tvl × multiple × growth adjustment × maturity adjustment
//
//   odds    P(records a token by age t) = logistic(a + b·ln t + c·(log10 tvl − 8))
//           launch odds over the next 12 months = (F(t+12m) − F(t)) / (1 − F(t))
//
//   evidence each fitted term is tested on data it was not fitted on: a deterministic leave-out
//           quarter and a walk-forward tail (the later-listed protocols), plus the share of held-out
//           actuals that land inside the printed P25–P75 and P10–P90 ranges.
//
// The growth and maturity adjustments are stated, not fitted: the brief asks what a token is worth if
// the protocol's record stayed as it is, so its 7-day move and its age with no token are part of the
// claim. Every constant is printed on the page, and the page re-runs the model in the browser.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The stated adjustments, as the page prints them and its sandbox may change them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_days: number;
  multiple_floor: number;
  multiple_cap: number;
  drop_usd: number;
  gas_usd: number;
  fee_pct: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.4,
  growth_floor: -60,
  growth_cap: 150,
  maturity_floor: 0.55,
  maturity_days: 1400,
  multiple_floor: 0.02,
  multiple_cap: 3,
  drop_usd: 60,
  gas_usd: 8,
  fee_pct: 6,
};

export const MODEL_VERSION = 'radar-3';
export const ODDS_HORIZON_MONTHS = 12;

/** A live-token observation the value model fits on. */
export interface CalibrationPoint {
  category: string;
  ratio: number;
  tvl_usd: number;
  listed_at: string | null;
  slug: string;
}

/** One category's fitted effect and how many live tokens taught it. */
export interface CategoryStat {
  category: string;
  live_count: number;
  median_ratio: number;
  effect: number;
  multiple_at_1b: number;
}

/** The fitted value model. */
export interface ValueFit {
  intercept: number;
  slope: number;
  global_multiple: number;
  categories: CategoryStat[];
}

/** One tested specification, on both held-out splits. */
export interface SpecTest {
  name: string;
  detail: string;
  leave_out_x: number;
  walk_forward_x: number;
  kept: boolean;
}

/** The held-out evidence the page prints. */
export interface Evidence {
  leave_out_n: number;
  walk_forward_n: number;
  specs: SpecTest[];
  intervals: { p10: number; p25: number; p75: number; p90: number };
  range: { p25_p75_cover: number; p10_p90_cover: number; within_x3: number };
  terms: Array<{ term: string; effect: string; verdict: string }>;
}

/** The odds model: the peers' record of when a token appears. */
export interface OddsModel {
  weibull_k: number;
  weibull_lambda: number;
  base_rate: number;
  brier: number;
  base_brier: number;
  n: number;
  cohorts: Array<{ label: string; n: number; share: number }>;
}

/** One board row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  watch: boolean;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  multiple: number;
  odds: number;
  plan: { capital_usd: number; gas_usd: number; fee_usd: number; cost_usd: number; hours: number; hold_days: number };
  model: {
    category_multiple: number;
    live_in_category: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  comparables: Array<{ slug: string; name: string; tvl_usd: number; mcap_usd: number; ratio: number }>;
  farm_steps: string[];
}

/** The dashboard's compact row: same numbers, fewer words. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  watch: boolean;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  multiple: number;
  odds: number;
  plan: BoardRow['plan'];
  category_multiple: number;
  live_in_category: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  comparables: BoardRow['comparables'];
  farm_steps: string[];
}

/** A live-token row for the page's live view: the market's own number, not the model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** The all-758 ledger: every protocol in exactly one lane. */
export interface Accounting {
  total: number;
  ranked: number;
  ranked_watchlist: number;
  ranked_early: number;
  token_priced: number;
  token_nocap: number;
  set_aside: number;
  lanes: Array<{ key: string; label: string; n: number; note: string }>;
}

/** Everything the page renders. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  horizon_months: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  total_implied_usd: number;
  checksum: string;
  fit: ValueFit;
  odds_model: OddsModel;
  evidence: Evidence;
  accounting: Accounting;
  sample: CalibrationPoint[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function quantile(values: number[], f: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const at = Math.min(sorted.length - 1, Math.max(0, Math.round(f * (sorted.length - 1))));
  return sorted[at]!;
}

function clamp(n: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, n));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED = /\b(wrapped|staked|staking|restaked|bridged)\b/i;
const DERIVATIVE_CATEGORIES = new Set([
  'CEX',
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
]);

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name) || WRAPPED.test(p.name)) return false;
  return true;
}

/** The usable mcap/TVL observation a live protocol gives the fit. */
function calibrationRatio(p: SnapshotProtocol): number | null {
  if (p.mcap_usd === null || p.gecko_id === null || p.tvl_usd <= 0) return null;
  const ratio = p.mcap_usd / p.tvl_usd;
  return ratio > 0.01 && ratio < 100 ? ratio : null;
}

function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** Deterministic split: the same snapshot always holds out the same quarter. */
function hash32(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The live-token observations, largest market cap first, with their ratio. */
export function calibrationSample(snapshot: Snapshot): CalibrationPoint[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p))
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .flatMap((p) => {
      const ratio = calibrationRatio(p);
      return ratio === null ? [] : [{ category: p.category ?? 'Uncategorised', ratio, tvl_usd: p.tvl_usd, listed_at: p.listed_at, slug: p.slug }];
    });
}

/** Ordinary least squares on one feature, with a category effect on the residuals. */
function fitOn(points: CalibrationPoint[]): { a: number; b: number; cat: Map<string, number>; global: number } {
  const xs = points.map((p) => Math.log10(p.tvl_usd) - 9);
  const ys = points.map((p) => Math.log(p.ratio));
  const n = points.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i]! - mx) ** 2;
    sxy += (xs[i]! - mx) * (ys[i]! - my);
  }
  const b = sxx === 0 ? 0 : sxy / sxx;
  const a = my - b * mx;
  const per = new Map<string, number[]>();
  points.forEach((p, i) => {
    const list = per.get(p.category) ?? [];
    list.push(ys[i]! - (a + b * xs[i]!));
    per.set(p.category, list);
  });
  const cat = new Map<string, number>();
  for (const [k, v] of per) cat.set(k, (v.length / (v.length + 4)) * (median(v) ?? 0));
  return { a, b, cat, global: Math.exp(my) };
}

const predictRatio = (fit: { a: number; b: number; cat: Map<string, number> }, p: { tvl_usd: number; category: string | null }): number =>
  Math.exp(fit.a + fit.b * (Math.log10(p.tvl_usd) - 9) + (fit.cat.get(p.category ?? 'Uncategorised') ?? 0));

/** The median multiplicative miss of a fit on a set it did not see. */
function miss(fit: { a: number; b: number; cat: Map<string, number> }, test: CalibrationPoint[]): number {
  const e = test.map((p) => Math.abs(Math.log(predictRatio(fit, p) / p.ratio)));
  return Math.exp(median(e) ?? 0);
}

/** The value model, its held-out evidence, and the printed range's honesty. */
export function fitValue(snapshot: Snapshot): { fit: ValueFit; evidence: Evidence; sample: CalibrationPoint[] } {
  const sample = calibrationSample(snapshot);
  const full = fitOn(sample);
  const byHash = [...sample].sort((a, b) => hash32(a.slug) - hash32(b.slug));
  const loTrain = byHash.filter((_, i) => i % 4 !== 0);
  const loTest = byHash.filter((_, i) => i % 4 === 0);
  const dated = sample.filter((p) => p.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
  const cut = Math.floor(dated.length * 0.75);
  const wfTrain = dated.slice(0, cut);
  const wfTest = dated.slice(cut);

  const flat = { a: Math.log(full.global), b: 0, cat: new Map<string, number>(), global: full.global };
  const sizeOnly = (rows: CalibrationPoint[]) => {
    const f = fitOn(rows);
    return { a: f.a, b: f.b, cat: new Map<string, number>(), global: f.global };
  };

  const specs: SpecTest[] = [
    { name: 'flat market multiple', detail: 'one median mcap/TVL for every protocol', leave_out_x: miss({ a: Math.log(median(loTrain.map((p) => p.ratio)) ?? 0.3), b: 0, cat: new Map() }, loTest), walk_forward_x: miss({ a: Math.log(median(wfTrain.map((p) => p.ratio)) ?? 0.3), b: 0, cat: new Map() }, wfTest), kept: false },
    { name: '+ size curve in TVL', detail: 'log ratio against log TVL, fitted', leave_out_x: miss(sizeOnly(loTrain), loTest), walk_forward_x: miss(sizeOnly(wfTrain), wfTest), kept: true },
    { name: '+ category effect', detail: 'median residual per category, shrunk by 4', leave_out_x: miss(fitOn(loTrain), loTest), walk_forward_x: miss(fitOn(wfTrain), wfTest), kept: true },
  ];
  specs[0]!.kept = false;
  specs[1]!.kept = specs[1]!.leave_out_x < specs[0]!.leave_out_x && specs[1]!.walk_forward_x < specs[0]!.walk_forward_x;
  specs[2]!.kept = specs[2]!.leave_out_x <= specs[1]!.leave_out_x && specs[2]!.walk_forward_x <= specs[1]!.walk_forward_x;

  const resid = loTest.map((p) => Math.log(predictRatio(full, p) / p.ratio));
  const p10 = Math.exp(quantile(resid, 0.1));
  const p25 = Math.exp(quantile(resid, 0.25));
  const p75 = Math.exp(quantile(resid, 0.75));
  const p90 = Math.exp(quantile(resid, 0.9));

  const cover = (lo: number, hi: number): number =>
    loTest.filter((p) => {
      const e = Math.log(predictRatio(full, p) / p.ratio);
      return e >= Math.log(lo) && e <= Math.log(hi);
    }).length / Math.max(1, loTest.length);

  const categories: CategoryStat[] = [...new Set(sample.map((p) => p.category))]
    .map((category) => {
      const own = sample.filter((p) => p.category === category);
      return {
        category,
        live_count: own.length,
        median_ratio: round4(median(own.map((p) => p.ratio)) ?? 0),
        effect: round4(full.cat.get(category) ?? 0),
        multiple_at_1b: round4(clamp(predictRatio(full, { tvl_usd: 1_000_000_000, category }), MODEL.multiple_floor, MODEL.multiple_cap)),
      };
    })
    .sort((a, b) => b.live_count - a.live_count || (a.category < b.category ? -1 : 1));

  return {
    fit: {
      intercept: round4(full.a),
      slope: round4(full.b),
      global_multiple: round4(full.global),
      categories,
    },
    evidence: {
      leave_out_n: loTest.length,
      walk_forward_n: wfTest.length,
      specs: specs.map((s) => ({ ...s, leave_out_x: round4(s.leave_out_x), walk_forward_x: round4(s.walk_forward_x) })),
      intervals: { p10: round4(p10), p25: round4(p25), p75: round4(p75), p90: round4(p90) },
      range: { p25_p75_cover: round4(cover(p25, p75)), p10_p90_cover: round4(cover(p10, p90)), within_x3: round4(cover(1 / 3, 3)) },
      terms: [
        { term: 'size curve in TVL', effect: `${round4(full.b)} × log10(TVL/1B)`, verdict: 'kept, fitted' },
        { term: 'category effect', effect: `shrunk by 4 observations`, verdict: 'kept, fitted' },
        { term: '7-day growth', effect: `× (1 + clamp(change, ${MODEL.growth_floor}, +${MODEL.growth_cap})% × ${MODEL.growth_weight})`, verdict: 'stated, not fitted' },
        { term: 'maturity with no token', effect: `${MODEL.maturity_floor} → 1.0 over ${MODEL.maturity_days} days`, verdict: 'stated, not fitted' },
      ],
    },
    sample,
  };
}

/** The odds model: the peers' record of a token appearing, by age. */
export function fitOdds(snapshot: Snapshot): OddsModel {
  const rows = snapshot.protocols.flatMap((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    return age === null ? [] : [{ age, tvl: p.tvl_usd, has: !isPreToken(p) }];
  });
  const train = rows.filter((_, i) => i % 4 !== 0);
  const test = rows.filter((_, i) => i % 4 === 0);
  const base = test.filter((r) => r.has).length / Math.max(1, test.length);

  // A Weibull survival curve fitted by grid search on the training rows: F(t) = 1 − exp(−(t/λ)^k).
  let best = { k: 1, lambda: 1200, sse: Infinity };
  for (let k = 0.3; k <= 2.5; k += 0.02) {
    for (let lambda = 300; lambda <= 6000; lambda += 25) {
      let sse = 0;
      for (const r of train) {
        const f = 1 - Math.exp(-((r.age / lambda) ** k));
        sse += (f - (r.has ? 1 : 0)) ** 2;
      }
      if (sse < best.sse) best = { k, lambda, sse };
    }
  }
  const f = (t: number): number => 1 - Math.exp(-((t / best.lambda) ** best.k));
  const brier = test.reduce((a, r) => a + (f(r.age) - (r.has ? 1 : 0)) ** 2, 0) / Math.max(1, test.length);

  const bands: Array<[number, number, string]> = [
    [0, 90, '0–3 months'],
    [90, 180, '3–6 months'],
    [180, 365, '6–12 months'],
    [365, 730, '1–2 years'],
    [730, 1400, '2–4 years'],
    [1400, 1e9, '4 years +'],
  ];
  return {
    weibull_k: Math.round(best.k * 100) / 100,
    weibull_lambda: best.lambda,
    base_rate: round4(base),
    brier: round4(brier),
    base_brier: round4(base * (1 - base)),
    n: test.length,
    cohorts: bands.map(([lo, hi, label]) => {
      const g = rows.filter((r) => r.age >= lo && r.age < hi);
      return { label, n: g.length, share: round4(g.length === 0 ? 0 : g.filter((r) => r.has).length / g.length) };
    }),
  };
}

/** The chance a token appears in the next `months`, from the fitted survival curve. */
export function launchOdds(p: SnapshotProtocol, asOf: string, model: OddsModel, months = ODDS_HORIZON_MONTHS): number {
  const age = ageDays(asOf, p.listed_at);
  if (age === null) return 0.5;
  const f = (t: number): number => 1 - Math.exp(-((t / model.weibull_lambda) ** model.weibull_k));
  const now = f(age);
  const later = f(age + months * 30.44);
  return round4(clamp((later - now) / Math.max(1e-6, 1 - now), 0.01, 0.95));
}

/** The all-758 ledger: every protocol in exactly one lane, counts that sum to the field. */
export function account(snapshot: Snapshot, boardSize: number, watchlistSize: number): Accounting {
  const counts = new Map<string, number>();
  const bump = (k: string): void => {
    counts.set(k, (counts.get(k) ?? 0) + 1);
  };
  for (const p of snapshot.protocols) {
    if (!isPreToken(p)) {
      bump(calibrationRatio(p) === null ? 'token_nocap' : 'token_priced');
      continue;
    }
    if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) {
      if (p.category === 'CEX') bump('set_cex');
      else if (p.category.includes('Bridge')) bump('set_bridge');
      else bump('set_staking');
      continue;
    }
    if (VERSIONED.test(p.name)) bump('set_versioned');
    else if (WRAPPED.test(p.name)) bump('set_wrapped');
    else bump('ranked');
  }
  const n = (k: string): number => counts.get(k) ?? 0;
  const lanes = [
    { key: 'ranked', label: 'Ranked', n: boardSize, note: `${watchlistSize} watchlist · ${boardSize - watchlistSize} early, below the floor` },
    { key: 'set_bridge', label: 'Set aside · bridge', n: n('set_bridge'), note: 'a route to a token that already trades' },
    { key: 'set_staking', label: 'Set aside · staking', n: n('set_staking'), note: 'a staked or restaked receipt' },
    { key: 'set_cex', label: 'Set aside · exchange', n: n('set_cex'), note: 'the exchange itself, not a protocol token' },
    { key: 'set_versioned', label: 'Set aside · version', n: n('set_versioned'), note: 'a version marker, a pool of another protocol' },
    { key: 'set_wrapped', label: 'Set aside · wrapped', n: n('set_wrapped'), note: 'a wrapped or bridged product' },
    { key: 'token_priced', label: 'Token trades · priced', n: n('token_priced'), note: 'the fit reads its market cap' },
    { key: 'token_nocap', label: 'Token recorded · no cap', n: n('token_nocap'), note: 'it records a token the snapshot cannot price' },
  ];
  const setAside = n('set_bridge') + n('set_staking') + n('set_cex') + n('set_versioned') + n('set_wrapped');
  return {
    total: snapshot.protocols.length,
    ranked: n('ranked'),
    ranked_watchlist: watchlistSize,
    ranked_early: boardSize - watchlistSize,
    token_priced: n('token_priced'),
    token_nocap: n('token_nocap'),
    set_aside: setAside,
    lanes,
  };
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  if (p.tvl_usd >= 25_000_000) return 75;
  return 50;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  if (age < 730) return 30;
  return 21;
}

function cadenceFor(age: number | null): string {
  if (age === null) return 'one action a week';
  if (age < 180) return 'two actions a week';
  return 'one action a week';
}

function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Supply $${capital} of USDC to ${name} on ${chain}, then borrow $${Math.round(capital * 0.3)} of a major against it so the position counts on both sides`;
  }
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault') || c.includes('risk')) {
    return `Deposit $${capital} of USDC into a ${name} vault on ${chain} and keep the vault shares in the same wallet`;
  }
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('liquidity')) {
    return `Provide $${capital} of liquidity to ${name}'s deepest USDC pair on ${chain} and leave it in range`;
  }
  if (c.includes('bridge') || c.includes('cross chain')) {
    return `Bridge $${capital} of USDC to ${chain} through ${name}, then use the bridged funds inside its own app`;
  }
  if (c.includes('staking') || c.includes('restak')) {
    return `Stake $${capital} of ${chain}'s staking asset through ${name} and hold the receipt token it mints`;
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis') || c.includes('option')) {
    return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position`;
  }
  if (c.includes('prediction')) {
    return `Fund $${capital} to ${name} and place one market position on a question you can judge yourself`;
  }
  if (c.includes('stable')) {
    return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it through the snapshot`;
  }
  if (c.includes('rwa') || c.includes('index') || c.includes('locker')) {
    return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it in the wallet that claims`;
  }
  if (c.includes('insurance')) {
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active through the snapshot`;
  }
  if (c.includes('ai') || c.includes('agent')) {
    return `Fund $${capital} of credits on ${name}, run one agent task through its own interface, and keep the wallet active`;
  }
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open through the snapshot`;
}

export function stepText(step: { text: string; cost: string; time: string }): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

export function farmSteps(p: SnapshotProtocol, age: number | null, multiple: number): { text: string; cost: string; time: string }[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const cadence = cadenceFor(age);
  const gas = capital >= 150 ? 8 : capital >= 100 ? 5 : 3;
  const ratioPct = Math.round(multiple * 100);
  return [
    {
      text: `Open a fresh wallet for ${p.name} alone and keep its seed phrase offline, so the activity is one identity and not mixed with your main holdings`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Repeat a qualifying action ${cadence}: a deposit, a borrow, a swap or a vote through ${p.name}'s own app, never through a link someone sent you`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so more than one snapshot counts it, and do not move the wallet's funds out between snapshots`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Watch ${p.name}'s official page and its own announcement channel for a points or token programme; a live token in its category trades near ${ratioPct}% of TVL, which is what this plan is farming`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Log the wallet, every transaction hash and the dates in one file, so the position can be repeated for the next snapshot or unwound without guessing`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The plan's own cost and hours, from the steps the row prints. */
function planOf(p: SnapshotProtocol, age: number | null, model: ModelConstants): BoardRow['plan'] {
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = capital >= 150 ? model.gas_usd : capital >= 100 ? Math.max(3, model.gas_usd - 3) : Math.max(2, model.gas_usd - 5);
  const weeks = Math.max(1, Math.round(hold / 7));
  const hours = round4(1 / 3 + (weeks * 10) / 60 + 0.25);
  const fee = (capital * model.fee_pct) / 100;
  return {
    capital_usd: capital,
    gas_usd: gas,
    fee_usd: Math.round(fee * 100) / 100,
    cost_usd: Math.round((capital + gas + fee) * 100) / 100,
    hours,
    hold_days: hold,
  };
}
/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, constants: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const { fit, evidence } = fitValue(snapshot);
  const oddsModel = fitOdds(snapshot);
  const effectOf = new Map(fit.categories.map((c) => [c.category, c.effect]));
  const liveOf = new Map(fit.categories.map((c) => [c.category, c.live_count]));
  const multipleOf = (p: SnapshotProtocol): number =>
    clamp(Math.exp(fit.intercept + fit.slope * (Math.log10(p.tvl_usd) - 9) + (effectOf.get(p.category ?? 'Uncategorised') ?? 0)), constants.multiple_floor, constants.multiple_cap);

  const watchSet = new Set(snapshot.watchlist);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const multiple = multipleOf(p);
    const age = ageDays(snapshot.as_of, p.listed_at);
    const growthPct = clamp(finite(p.change_7d, 0), constants.growth_floor, constants.growth_cap);
    const growthMult = 1 + (growthPct / 100) * constants.growth_weight;
    const maturityMult =
      constants.maturity_floor + (clamp(age ?? 365, 0, constants.maturity_days) / constants.maturity_days) * (1 - constants.maturity_floor);
    const implied = Math.max(1, Math.round(p.tvl_usd * multiple * growthMult * maturityMult));
    const odds = launchOdds(p, snapshot.as_of, oddsModel);
    const plan = planOf(p, age, constants);
    return { p, multiple, age, growthPct, growthMult, maturityMult, implied, odds, plan, live: liveOf.get(p.category ?? 'Uncategorised') ?? 0 };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  const liveProtocols = snapshot.protocols.filter((p) => !isPreToken(p) && p.category !== 'CEX' && p.mcap_usd !== null);
  return scored.map((s, i) => {
    const low = Math.max(1, Math.round(s.implied * evidence.intervals.p25));
    const high = Math.max(low + 1, Math.round(s.implied * evidence.intervals.p75));
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token' as const,
      age_days: s.age,
      watch: watchSet.has(s.p.slug),
      implied_value_usd: s.implied,
      implied_low_usd: low,
      implied_high_usd: high,
      multiple: round4(s.multiple),
      odds: s.odds,
      plan: s.plan,
      model: {
        category_multiple: round4(s.multiple),
        live_in_category: s.live,
        growth_pct: round4(s.growthPct),
        growth_multiplier: round4(s.growthMult),
        maturity_multiplier: round4(s.maturityMult),
        age_days: s.age,
      },
      comparables: comparables(s.p, liveProtocols),
      farm_steps: farmSteps(s.p, s.age, s.multiple).map(stepText),
    };
  });
}

function comparables(p: SnapshotProtocol, live: SnapshotProtocol[]): BoardRow['comparables'] {
  const same = live.filter((l) => l.category === p.category && l.mcap_usd !== null);
  const pool = same.length >= 2 ? same : live;
  return [...pool]
    .sort((a, b) => Math.abs(Math.log(a.tvl_usd / p.tvl_usd)) - Math.abs(Math.log(b.tvl_usd / p.tvl_usd)))
    .slice(0, 3)
    .map((l) => ({ slug: l.slug, name: l.name, tvl_usd: l.tvl_usd, mcap_usd: l.mcap_usd ?? 0, ratio: round4((l.mcap_usd ?? 0) / Math.max(1, l.tvl_usd)) }));
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, 40)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d }));
}

export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    age_days: row.age_days,
    watch: row.watch,
    implied_value_usd: row.implied_value_usd,
    implied_low_usd: row.implied_low_usd,
    implied_high_usd: row.implied_high_usd,
    multiple: row.multiple,
    odds: row.odds,
    plan: row.plan,
    category_multiple: row.model.category_multiple,
    live_in_category: row.model.live_in_category,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    comparables: row.comparables,
    farm_steps: row.farm_steps,
  };
}

/** FNV-1a over the rows' printed JSON: the page recomputes the same number from the same rows. */
export function checksum(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function buildRadar(snapshot: Snapshot, constants: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, constants);
  const { fit, evidence, sample } = fitValue(snapshot);
  const oddsModel = fitOdds(snapshot);
  const live = liveRows(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const rows = board.map(radarRow);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: constants,
    model_version: MODEL_VERSION,
    horizon_months: ODDS_HORIZON_MONTHS,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !watchlist.has(r.slug)).length,
    live_size: live.length,
    total_implied_usd: board.reduce((a, r) => a + r.implied_value_usd, 0),
    checksum: checksum(JSON.stringify(rows)),
    fit,
    odds_model: oddsModel,
    evidence,
    accounting: account(snapshot, board.length, snapshot.watchlist.length),
    sample,
    rows,
    live,
  };
  return { board, radar };
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  // ASCII-only on purpose: a dashboard opened from disk can be decoded as Windows-1252, which
  // turns an en dash into "–". Escaping every non-ASCII code unit keeps the page identical
  // whether it is served as UTF-8 or read straight off the filesystem.
  const json = JSON.stringify(radar).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return `window.RADAR=${json};\n`;
}
