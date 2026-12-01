// The token radar's model: one sealed snapshot in, one ranked board out, with its evidence.
//
// Three things are learned from the snapshot itself, never from a list of names:
//
//   value   log(mcap/tvl) = a + b·(log10(tvl) − 9) + category effect   (fit on live-token protocols)
//           multiple      = exp(that), clamped
//           implied       = tvl × multiple × growth adjustment × maturity adjustment
//
//   odds    P(records a token by age t) = 1 − exp(−(t/λ)^k), a Weibull curve fitted on the peers
//           launch odds over the next 12 months = (F(t+12m) − F(t)) / (1 − F(t))
//
//   evidence every added term is tested on data it was not fitted on: a deterministic leave-out
//           quarter and a walk-forward tail (the later-listed protocols). A term stays only when it
//           lowers both misses and its sign survives a bootstrap; the odds ladder tests five added
//           terms the same way, on a held-out quarter's Brier score.
//
// The growth and maturity adjustments are stated, not fitted: the brief asks what a token is worth if
// the protocol's record stayed as it is, so its 7-day move and its age with no token are part of the
// claim. Every constant is printed on the page, and the page refits both models in the browser.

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
  ticket_usd: number;
  drop_share_pct: number;
  tbill_pct: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.4,
  growth_floor: -60,
  growth_cap: 150,
  maturity_floor: 0.55,
  maturity_days: 1400,
  multiple_floor: 0.02,
  multiple_cap: 3,
  ticket_usd: 5000,
  drop_share_pct: 3.5,
  tbill_pct: 4.6,
};

export const MODEL_VERSION = 'radar-5';
export const ODDS_HORIZON_MONTHS = 12;

/** One live-token observation the value model fits on. */
export interface CalibrationPoint {
  category: string;
  ratio: number;
  tvl_usd: number;
  listed_at: string | null;
  slug: string;
  name: string;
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

/** One tested value specification, on both held-out splits. */
export interface SpecTest {
  name: string;
  detail: string;
  leave_out_x: number;
  walk_forward_x: number;
  sign_holds: number | null;
  verdict: 'baseline' | 'kept' | 'not kept';
}

/** One band's coverage on both held-out splits. */
export interface RangeBand {
  band: string;
  leave_out: number;
  walk_forward: number;
}

/** The held-out evidence the page prints. */
export interface Evidence {
  leave_out_n: number;
  walk_forward_n: number;
  specs: SpecTest[];
  range_bands: RangeBand[];
  intervals: { p10: number; p25: number; p75: number; p90: number };
  terms_kept: number;
  terms_tested: number;
  rank_note: string;
}

/** One tested odds specification. */
export interface OddsSpec {
  name: string;
  detail: string;
  brier: number;
  kept: boolean;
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
  specs: OddsSpec[];
  terms_kept: number;
  terms_tested: number;
}

/** One board row. */
export interface BoardRow {
  rank: number;
  rank_low: number;
  rank_high: number;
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
  expected_value_usd: number;
  multiple: number;
  odds: number;
  plan: {
    ticket_usd: number;
    gas_usd: number;
    fee_usd: number;
    cost_usd: number;
    cash_usd: number;
    hours: number;
    hold_days: number;
    drop_usd: number;
    bench_usd: number;
    net_usd: number;
    net_per_hour_usd: number;
    verdict: 'farm' | 'thin' | 'skip';
  };
  model: {
    category_multiple: number;
    live_in_category: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    tvl_up: number;
    growth_up: number;
    age_up: number;
  };
  comparables: Array<{ slug: string; name: string; tvl_usd: number; mcap_usd: number; ratio: number }>;
  farm_steps: string[];
  action_label: string;
}

/** The dashboard's compact row: same numbers, fewer words. */
export interface RadarRow {
  rank: number;
  rank_low: number;
  rank_high: number;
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
  expected_value_usd: number;
  multiple: number;
  odds: number;
  plan: BoardRow['plan'];
  category_multiple: number;
  live_in_category: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  tvl_up: number;
  growth_up: number;
  age_up: number;
  comparables: BoardRow['comparables'];
  farm_steps: string[];
  action_label: string;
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
  sample: Array<CalibrationPoint & { growth: number; years: number; chains: number }>;
  priced: { n: number; median_miss: number; within2: number };
  odds_sample: Array<[number, number]>;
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
const round2 = (n: number): number => Math.round(n * 100) / 100;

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
export function calibrationSample(snapshot: Snapshot): Array<CalibrationPoint & { growth: number; years: number; chains: number }> {
  return snapshot.protocols
    .filter((p) => !isPreToken(p))
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .flatMap((p) => {
      const ratio = calibrationRatio(p);
      if (ratio === null) return [];
      const age = ageDays(snapshot.as_of, p.listed_at);
      return [{
        category: p.category ?? 'Uncategorised',
        ratio,
        tvl_usd: p.tvl_usd,
        listed_at: p.listed_at,
        slug: p.slug,
        name: p.name,
        growth: clamp(finite(p.change_7d, 0), -60, 150) / 100,
        years: Math.max(1 / 365, (age ?? 365) / 365),
        chains: p.chains.length,
      }];
    });
}

type FitPoint = CalibrationPoint & { growth: number; years: number; chains: number };
interface Fitted {
  weights: number[];
  cat: Map<string, number>;
  useCat: boolean;
  feature: (p: FitPoint) => number[];
}

/** Solve a small normal-equation system with a tiny ridge and Gaussian elimination. */
function solve(A: number[][], b: number[]): number[] {
  const k = b.length;
  for (let c = 0; c < k; c++) {
    let piv = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[piv]![c]!)) piv = r;
    [A[c], A[piv]] = [A[piv]!, A[c]!];
    [b[c], b[piv]] = [b[piv]!, b[c]!];
    const d = A[c]![c] || 1e-12;
    for (let l = c; l < k; l++) A[c]![l]! /= d;
    b[c]! /= d;
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const f = A[r]![c]!;
      if (f === 0) continue;
      for (let l = c; l < k; l++) A[r]![l]! -= f * A[c]![l]!;
      b[r]! -= f * b[c]!;
    }
  }
  return b;
}

/** Ordinary least squares on a feature builder, with a shrunk category effect on the residuals. */
function fitFeatures(points: FitPoint[], feature: (p: FitPoint) => number[], useCat: boolean): Fitted {
  const X = points.map(feature);
  const y = points.map((p) => Math.log(p.ratio));
  const k = X[0]!.length;
  const A = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const b = new Array<number>(k).fill(0);
  for (let i = 0; i < points.length; i++) {
    for (let j = 0; j < k; j++) {
      b[j]! += X[i]![j]! * y[i]!;
      for (let l = 0; l < k; l++) A[j]![l]! += X[i]![j]! * X[i]![l]!;
    }
  }
  for (let j = 0; j < k; j++) A[j]![j]! += 1e-8;
  const weights = solve(A, b);
  const cat = new Map<string, number>();
  if (useCat) {
    const per = new Map<string, number[]>();
    points.forEach((p, i) => {
      const e = y[i]! - X[i]!.reduce((s, v, j) => s + v * weights[j]!, 0);
      const list = per.get(p.category) ?? [];
      list.push(e);
      per.set(p.category, list);
    });
    for (const [key, v] of per) cat.set(key, (v.length / (v.length + 4)) * (median(v) ?? 0));
  }
  return { weights, cat, useCat, feature };
}

const predictRatio = (fit: Fitted, p: { tvl_usd: number; category: string | null } & Partial<FitPoint>): number => {
  const row = { growth: 0, years: 1, chains: 0, ...p } as FitPoint;
  const x = fit.feature(row);
  const z = x.reduce((s, v, j) => s + v * fit.weights[j]!, 0) + (fit.useCat ? (fit.cat.get(p.category ?? 'Uncategorised') ?? 0) : 0);
  return Math.exp(z);
};

/** The median multiplicative miss of a fit on a set it did not see. */
function miss(fit: Fitted, test: FitPoint[]): number {
  const e = test.map((p) => Math.abs(Math.log(predictRatio(fit, p) / p.ratio)));
  return Math.exp(median(e) ?? 0);
}

const sizeFeature = (p: FitPoint): number[] => [1, Math.log10(p.tvl_usd) - 9];
const flatFeature = (): number[] => [1];

/** The value model, its ablation ladder, its held-out evidence and the printed range's honesty. */
export function fitValue(snapshot: Snapshot): { fit: ValueFit; evidence: Evidence; sample: FitPoint[] } {
  const sample = calibrationSample(snapshot);
  const full = fitFeatures(sample, sizeFeature, true);
  const byHash = [...sample].sort((a, b) => hash32(a.slug) - hash32(b.slug));
  const loTrain = byHash.filter((_, i) => i % 4 !== 0);
  const loTest = byHash.filter((_, i) => i % 4 === 0);
  const dated = sample.filter((p) => p.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
  const cut = Math.floor(dated.length * 0.75);
  const wfTrain = dated.slice(0, cut);
  const wfTest = dated.slice(cut);

  type Spec = { name: string; detail: string; feature: (p: FitPoint) => number[]; cat: boolean; signIndex: number | null };
  const defs: Spec[] = [
    { name: 'flat market multiple', detail: 'one median mcap/TVL for every protocol', feature: flatFeature, cat: false, signIndex: null },
    { name: '+ size curve in TVL', detail: 'log ratio against log TVL, fitted', feature: sizeFeature, cat: false, signIndex: 1 },
    { name: '+ category effect', detail: 'median residual per category, shrunk by 4', feature: sizeFeature, cat: true, signIndex: null },
    { name: '+ 7-day TVL growth', detail: 'adds the 7-day move as a price signal', feature: (p) => [1, Math.log10(p.tvl_usd) - 9, p.growth], cat: true, signIndex: 2 },
    { name: '+ years listed', detail: 'adds how long the protocol has run', feature: (p) => [1, Math.log10(p.tvl_usd) - 9, Math.log(p.years)], cat: true, signIndex: 2 },
    { name: '+ chain count', detail: 'adds how many chains it is deployed on', feature: (p) => [1, Math.log10(p.tvl_usd) - 9, p.chains], cat: true, signIndex: 2 },
    { name: '+ growth and years', detail: 'both price signals at once', feature: (p) => [1, Math.log10(p.tvl_usd) - 9, p.growth, Math.log(p.years)], cat: true, signIndex: null },
  ];

  let signHolds: (number | null)[] = defs.map(() => null);
  const fits: Fitted[] = [];
  const specs: SpecTest[] = defs.map((d, i) => {
    const lo = fitFeatures(loTrain, d.feature, d.cat);
    const wf = fitFeatures(wfTrain, d.feature, d.cat);
    fits.push(lo);
    return {
      name: d.name,
      detail: d.detail,
      leave_out_x: round2(miss(lo, loTest)),
      walk_forward_x: round2(miss(wf, wfTest)),
      sign_holds: null,
      verdict: 'not kept' as const,
    };
  });

  // A scalar added term must keep its sign in at least 80% of 60 deterministic bootstraps.
  defs.forEach((d, i) => {
    if (d.signIndex === null) return;
    const fullFit = fitFeatures(loTrain, d.feature, d.cat);
    const sign = Math.sign(fullFit.weights[d.signIndex] ?? 0);
    let hold = 0;
    for (let b = 0; b < 60; b++) {
      const boot = loTrain.map((_, j) => loTrain[hash32(`boot${b}:${j}`) % loTrain.length]!);
      const fitted = fitFeatures(boot, d.feature, d.cat);
      if (Number.isFinite(fitted.weights[d.signIndex] ?? NaN) && Math.sign(fitted.weights[d.signIndex] ?? 0) === sign) hold++;
    }
    signHolds[i] = round4(hold / 60);
    specs[i]!.sign_holds = round4(hold / 60);
  });

  // Keep a term only when it lowers both misses and its sign survives.
  const flat = specs[0]!;
  flat.verdict = 'baseline';
  const size = specs[1]!;
  size.verdict = size.leave_out_x < flat.leave_out_x && size.walk_forward_x < flat.walk_forward_x ? 'kept' : 'not kept';
  const cat = specs[2]!;
  cat.verdict = cat.leave_out_x <= size.leave_out_x && cat.walk_forward_x <= size.walk_forward_x ? 'kept' : 'not kept';
  for (let i = 3; i < specs.length; i++) {
    const s = specs[i]!;
    const holds = s.sign_holds === null ? true : s.sign_holds >= 0.8;
    s.verdict = holds && s.leave_out_x < cat.leave_out_x && s.walk_forward_x < cat.walk_forward_x ? 'kept' : 'not kept';
  }

  const resid = loTest.map((p) => Math.log(predictRatio(full, p) / p.ratio));
  const p10 = Math.exp(quantile(resid, 0.1));
  const p25 = Math.exp(quantile(resid, 0.25));
  const p75 = Math.exp(quantile(resid, 0.75));
  const p90 = Math.exp(quantile(resid, 0.9));

  const cover = (rows: FitPoint[], fitted: Fitted, lo: number, hi: number): number =>
    rows.filter((p) => {
      const e = Math.log(predictRatio(fitted, p) / p.ratio);
      return e >= Math.log(lo) && e <= Math.log(hi);
    }).length / Math.max(1, rows.length);

  const wfFit = fitFeatures(wfTrain, sizeFeature, true);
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

  const added = specs.slice(1);
  return {
    fit: {
      intercept: round4(full.weights[0] ?? 0),
      slope: round4(full.weights[1] ?? 0),
      global_multiple: round4(Math.exp(median(sample.map((p) => Math.log(p.ratio))) ?? 0)),
      categories,
    },
    evidence: {
      leave_out_n: loTest.length,
      walk_forward_n: wfTest.length,
      specs,
      range_bands: [
        { band: 'within ×3 of the fit', leave_out: round4(cover(loTest, full, 1 / 3, 3)), walk_forward: round4(cover(wfTest, wfFit, 1 / 3, 3)) },
        { band: 'inside P25–P75', leave_out: round4(cover(loTest, full, p25, p75)), walk_forward: round4(cover(wfTest, wfFit, p25, p75)) },
        { band: 'inside P10–P90', leave_out: round4(cover(loTest, full, p10, p90)), walk_forward: round4(cover(wfTest, wfFit, p10, p90)) },
      ],
      intervals: { p10: round4(p10), p25: round4(p25), p75: round4(p75), p90: round4(p90) },
      terms_kept: added.filter((s) => s.verdict === 'kept').length,
      terms_tested: added.length,
      rank_note: '60 bootstrap refits of the live sample; the printed range is the 10th–90th percentile rank.',
    },
    sample,
  };
}

/** The odds model: the peers' record of a token appearing, by age, with its ablation ladder. */
export function fitOdds(snapshot: Snapshot): OddsModel {
  const rows = snapshot.protocols.flatMap((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    return age === null ? [] : [{ age, tvl: p.tvl_usd, cat: p.category ?? 'Uncategorised', growth: clamp(finite(p.change_7d, 0), -60, 150) / 100, chains: p.chains.length, has: !isPreToken(p) }];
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
  const brier = (set: typeof rows, g: (r: (typeof rows)[number]) => number): number =>
    set.reduce((a, r) => a + (g(r) - (r.has ? 1 : 0)) ** 2, 0) / Math.max(1, set.length);

  const sigmoid = (z: number): number => 1 / (1 + Math.exp(-z));
  const logit = (p: number): number => Math.log(p / (1 - p));
  const scale = (p: number): number => Math.min(0.999, Math.max(0.001, p));
  const offsetFit = (x: (r: (typeof rows)[number]) => number): number => {
    let c = 0;
    for (let it = 0; it < 300; it++) {
      let g = 0;
      for (const r of train) g += (sigmoid(logit(scale(f(r.age))) + c * x(r)) - (r.has ? 1 : 0)) * x(r);
      c -= (0.3 * g) / train.length;
    }
    return c;
  };

  const sizeX = (r: (typeof rows)[number]): number => Math.log10(r.tvl) - 8;
  const growthX = (r: (typeof rows)[number]): number => r.growth;
  const chainX = (r: (typeof rows)[number]): number => r.chains;
  const cSize = offsetFit(sizeX);
  const cGrowth = offsetFit(growthX);
  const cChain = offsetFit(chainX);

  const catTrain = new Map<string, number>();
  for (const r of train) catTrain.set(r.cat, (catTrain.get(r.cat) ?? 0) + 1);
  const catOff = new Map<string, number>();
  for (const [c, n] of catTrain) if (n >= 5) catOff.set(c, 0);
  for (let it = 0; it < 200; it++) {
    const g = new Map<string, number>();
    for (const r of train) {
      const p = sigmoid(logit(scale(f(r.age))) + (catOff.get(r.cat) ?? 0));
      g.set(r.cat, (g.get(r.cat) ?? 0) + (p - (r.has ? 1 : 0)));
    }
    for (const [c, v] of g) {
      if (!catOff.has(c)) continue;
      catOff.set(c, (catOff.get(c) ?? 0) - (0.3 * v) / Math.max(1, catTrain.get(c) ?? 1));
    }
    for (const [c, v] of catOff) catOff.set(c, v * 0.995);
  }
  const withOffset = (x: (r: (typeof rows)[number]) => number, c: number) => (r: (typeof rows)[number]): number =>
    sigmoid(logit(scale(f(r.age))) + c * x(r));

  const ageBrier = brier(test, (r) => f(r.age));
  const specs: OddsSpec[] = [
    { name: 'base rate', detail: 'the same share for every protocol', brier: round4(brier(test, () => base)), kept: false },
    { name: '+ age (Weibull)', detail: `λ = ${best.lambda} days, k = ${best.k.toFixed(2)}`, brier: round4(ageBrier), kept: true },
    { name: '+ size in TVL', detail: `coefficient ${cSize.toFixed(3)} on log10(TVL/100M)`, brier: round4(brier(test, withOffset(sizeX, cSize))), kept: false },
    { name: '+ 7-day growth', detail: `coefficient ${cGrowth.toFixed(3)} on the 7-day move`, brier: round4(brier(test, withOffset(growthX, cGrowth))), kept: false },
    { name: '+ category effect', detail: `${catOff.size} categories with 5 or more peers`, brier: round4(brier(test, (r) => sigmoid(logit(scale(f(r.age))) + (catOff.get(r.cat) ?? 0)))), kept: false },
    { name: '+ chain count', detail: `coefficient ${cChain.toFixed(3)} on chains deployed`, brier: round4(brier(test, withOffset(chainX, cChain))), kept: false },
  ];
  for (let i = 2; i < specs.length; i++) specs[i]!.kept = specs[i]!.brier < ageBrier - 0.002;

  const bands: Array<[number, number, string]> = [
    [0, 1, '0–1 year'],
    [1, 2, '1–2 years'],
    [2, 3, '2–3 years'],
    [3, 1e9, '3 years +'],
  ];
  return {
    weibull_k: Math.round(best.k * 100) / 100,
    weibull_lambda: best.lambda,
    base_rate: round4(base),
    brier: round4(ageBrier),
    base_brier: round4(brier(test, () => base)),
    n: test.length,
    cohorts: bands.map(([lo, hi, label]) => {
      const g = rows.filter((r) => r.age / 365 >= lo && r.age / 365 < hi);
      return { label, n: g.length, share: round4(g.length === 0 ? 0 : g.filter((r) => r.has).length / g.length) };
    }),
    specs,
    terms_kept: specs.filter((s) => s.kept).length,
    terms_tested: specs.length - 1,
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

function gasFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 8;
  if (p.tvl_usd >= 1_000_000_000) return 6;
  if (p.tvl_usd >= 100_000_000) return 5;
  return 3;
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

export function actionLabel(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  const at = (w: string) => new RegExp(`\\b${w}`).test(c);
  if (at('lend') || at('cdp') || c.includes('collateral')) return 'supply + borrow';
  if (at('curator') || at('allocator') || at('vault') || at('risk')) return 'vault deposit';
  if (at('dex') || at('yield') || c.includes('leveraged farm') || at('liquidity')) return 'LP and hold';
  if (c.includes('bridge') || c.includes('cross chain')) return 'bridge and use';
  if (at('staking') || c.includes('restak')) return 'stake and hold';
  if (at('perpetual') || at('derivative') || at('basis') || at('option')) return 'hedged margin';
  if (at('prediction')) return 'market position';
  if (c.includes('stable')) return 'mint stable';
  if (at('rwa') || at('index') || at('locker')) return 'mint yield asset';
  if (at('insurance')) return 'buy cover';
  if (at('ai') || at('agent')) return 'agent credits';
  if (at('chain')) return 'use the app';
  return 'deposit and hold';
}

export function stepText(step: { text: string; cost: string; time: string }): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

export function farmSteps(p: SnapshotProtocol, age: number | null, multiple: number, ticket = MODEL.ticket_usd): { text: string; cost: string; time: string }[] {
  const chain = chainOf(p);
  const hold = holdDaysFor(age);
  const cadence = cadenceFor(age);
  const gas = gasFor(p);
  const ratioPct = Math.round(multiple * 100);
  return [
    {
      text: `Day 0 \u2014 Open a fresh wallet for ${p.name} alone and keep its seed phrase offline, so the activity is one identity and not mixed with your main holdings`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: `Day 0 \u2014 ` + actionFor(p, ticket, chain),
      cost: `$${ticket.toLocaleString('en-US')} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Day 0 \u2014 Approve only the exact contract ${p.name}'s own app names for this position, with no unlimited allowance, and revoke it when the position closes`,
      cost: 'about $1.50 of gas for the approval',
      time: '5 minutes',
    },
    {
      text: `Day 1 \u2014 Repeat a qualifying action ${cadence}: a deposit, a borrow, a swap or a vote through ${p.name}'s own app, never through a link someone sent you`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Day 7 \u2014 Check the health of the position before every extra deposit: if ${p.name}'s TVL falls below ${Math.max(1, Math.round(p.tvl_usd * 0.7 / 1e6))}M, stop adding and plan the exit`,
      cost: 'no fee to check, and $2 to unwind if it comes to that',
      time: '5 minutes a week',
    },
    {
      text: `Days 0\u2013${hold} \u2014 Hold the position for at least ${hold} days so more than one snapshot counts it, and do not move the wallet's funds out between snapshots`,
      cost: `the $${ticket.toLocaleString('en-US')} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Day 7 \u2014 Watch ${p.name}'s official page and its own announcement channel for a points or token programme; a live token in its category trades near ${ratioPct}% of TVL, which is what this plan is farming`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Day ${hold} \u2014 Before claiming anything, open ${p.name}'s official site in a fresh tab and compare the token address it prints with the one in the announcement, never with a link from a reply or a direct message`,
      cost: 'no fee, and a hardware wallet to sign if you have one',
      time: '10 minutes',
    },
    {
      text: `Day ${hold} \u2014 Log the wallet, every transaction hash and the dates in one file, so the position can be repeated for the next snapshot or unwound without guessing`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The plan's own cost, hours and ticket economics. A stablecoin deposit needs no swap, so the
 *  cash cost is gas alone. The drop is the pool's share of the launch value split by deposit:
 *  the ticket's share of TVL. The T-bill is the benchmark the net has to clear, not a cost. */
function planOf(p: SnapshotProtocol, age: number | null, impliedUsd: number, model: ModelConstants): BoardRow['plan'] {
  const ticket = model.ticket_usd;
  const hold = holdDaysFor(age);
  const gas = gasFor(p);
  const weeks = Math.max(1, Math.round(hold / 7));
  const hours = round4(1 / 3 + (weeks * 10) / 60 + 0.25 + 0.25);
  const drop = Math.round(((model.drop_share_pct / 100) * impliedUsd * ticket / Math.max(1, p.tvl_usd)) * 100) / 100;
  const bench = Math.round(ticket * (model.tbill_pct / 100) * (hold / 365) * 100) / 100;
  const net = Math.round((drop - gas) * 100) / 100;
  return {
    ticket_usd: ticket,
    gas_usd: gas,
    fee_usd: 0,
    cost_usd: gas,
    cash_usd: Math.round((ticket + gas) * 100) / 100,
    hours,
    hold_days: hold,
    drop_usd: drop,
    bench_usd: bench,
    net_usd: net,
    net_per_hour_usd: Math.round((net / Math.max(0.05, hours)) * 100) / 100,
    verdict: net > bench ? 'farm' : net > 0 ? 'thin' : 'skip',
  };
}

/** The protocols the board ranks, strongest first, with ranks 1..n and their bootstrap rank range. */
export function buildBoard(snapshot: Snapshot, constants: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const { fit, evidence, sample } = fitValue(snapshot);
  const oddsModel = fitOdds(snapshot);
  const categoryEffect = new Map(fit.categories.map((c) => [c.category, c.effect]));
  const liveOf = new Map(fit.categories.map((c) => [c.category, c.live_count]));
  const multipleOf = (p: SnapshotProtocol): number =>
    clamp(Math.exp(fit.intercept + fit.slope * (Math.log10(p.tvl_usd) - 9) + (categoryEffect.get(p.category ?? 'Uncategorised') ?? 0)), constants.multiple_floor, constants.multiple_cap);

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
    // What the same equation says with one input moved, as a multiple of today's figure: the page
    // prints these beside the derivation, so the response to TVL, growth and age is visible, not claimed.
    const valueAt = (tvl: number, growth: number, days: number) => {
      const m = clamp(Math.exp(fit.intercept + fit.slope * (Math.log10(tvl) - 9) + (categoryEffect.get(p.category ?? 'Uncategorised') ?? 0)), constants.multiple_floor, constants.multiple_cap);
      const g = clamp(growth, constants.growth_floor, constants.growth_cap);
      const mat = constants.maturity_floor + (clamp(days, 0, constants.maturity_days) / constants.maturity_days) * (1 - constants.maturity_floor);
      return tvl * m * (1 + (g / 100) * constants.growth_weight) * mat;
    };
    const base = valueAt(p.tvl_usd, growthPct, age ?? 365);
    const tvlUp = valueAt(p.tvl_usd * 1.3, growthPct, age ?? 365) / base;
    const growthUp = valueAt(p.tvl_usd, growthPct + 20, age ?? 365) / base;
    const ageUp = valueAt(p.tvl_usd, growthPct, (age ?? 365) + 365) / base;
    const odds = launchOdds(p, snapshot.as_of, oddsModel);
    const expected = Math.max(1, Math.round(implied * odds));
    const plan = planOf(p, age, implied, constants);
    return { p, multiple, age, growthPct, growthMult, maturityMult, implied, impliedLow: Math.max(1, Math.round(implied * evidence.intervals.p25)), impliedHigh: Math.max(1, Math.round(implied * evidence.intervals.p75)), odds, plan, live: liveOf.get(p.category ?? 'Uncategorised') ?? 0, growthMultC: Math.min(150, Math.max(-60, growthPct)) / 100, tvlUp, growthUp, ageUp };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  // Rank range: 60 deterministic bootstrap refits of the live sample, rescored on every row.
  const ranks = new Map<string, number[]>();
  for (const s of scored) ranks.set(s.p.slug, []);
  for (let b = 0; b < 60; b++) {
    const boot = sample.map((_, j) => sample[hash32(`rank${b}:${j}`) % sample.length]!);
    const fitted = fitFeatures(boot, (p) => [1, Math.log10(p.tvl_usd) - 9], true);
    const scoredBoot = scored.map((s) => {
      const effect = fitted.cat.get(s.p.category ?? 'Uncategorised') ?? 0;
      const m = clamp(Math.exp(fitted.weights[0]! + fitted.weights[1]! * (Math.log10(s.p.tvl_usd) - 9) + effect), constants.multiple_floor, constants.multiple_cap);
      return { slug: s.p.slug, value: s.p.tvl_usd * m * s.growthMult * s.maturityMult };
    });
    scoredBoot.sort((a, b) => b.value - a.value);
    scoredBoot.forEach((x, i) => ranks.get(x.slug)!.push(i + 1));
  }

  const liveProtocols = snapshot.protocols.filter((p) => !isPreToken(p) && p.category !== 'CEX' && p.mcap_usd !== null);
  return scored.map((s, i) => {
    const list = ranks.get(s.p.slug) ?? [i + 1];
    // The band is the 10th-90th percentile of the bootstrap ranks; the point rank always sits inside it.
    const low = Math.min(i + 1, Math.max(1, Math.round(quantile(list, 0.1))));
    const high = Math.max(i + 1, low, Math.round(quantile(list, 0.9)));
    return {
      rank: i + 1,
      rank_low: low,
      rank_high: high,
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
      implied_low_usd: s.impliedLow,
      implied_high_usd: s.impliedHigh,
      expected_value_usd: Math.max(1, Math.round(s.implied * s.odds)),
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
        tvl_up: round4(s.tvlUp),
        growth_up: round4(s.growthUp),
        age_up: round4(s.ageUp),
      },
      comparables: comparables(s.p, liveProtocols),
      farm_steps: farmSteps(s.p, s.age, s.multiple, constants.ticket_usd).map(stepText),
      action_label: actionLabel(s.p),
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
    rank_low: row.rank_low,
    rank_high: row.rank_high,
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
    expected_value_usd: row.expected_value_usd,
    multiple: row.multiple,
    odds: row.odds,
    plan: row.plan,
    category_multiple: row.model.category_multiple,
    live_in_category: row.model.live_in_category,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    tvl_up: row.model.tvl_up,
    growth_up: row.model.growth_up,
    age_up: row.model.age_up,
    comparables: row.comparables,
    farm_steps: row.farm_steps,
    action_label: row.action_label,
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
  const oddsSample: Array<[number, number]> = snapshot.protocols.flatMap((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    return age === null ? [] : [[age, isPreToken(p) ? 0 : 1]];
  });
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
    priced: (() => {
      const effect = new Map(fit.categories.map((c) => [c.category, c.effect]));
      const miss = sample
        .map((p) =>
          Math.abs(
            Math.log(
              p.ratio /
                clamp(
                  Math.exp(fit.intercept + fit.slope * (Math.log10(p.tvl_usd) - 9) + (effect.get(p.category ?? 'Uncategorised') ?? 0)),
                  constants.multiple_floor,
                  constants.multiple_cap,
                ),
            ),
          ),
        )
        .sort((a, b) => a - b);
      return { n: miss.length, median_miss: Math.round(Math.exp(miss[Math.floor(miss.length / 2)] ?? 0) * 100) / 100, within2: miss.filter((x) => x <= Math.log(2)).length };
    })(),
    odds_sample: oddsSample,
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
  // turns an en dash into "â€“". Escaping every non-ASCII code unit keeps the page identical
  // whether it is served as UTF-8 or read straight off the filesystem.
  const json = JSON.stringify(radar).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return `window.RADAR=${json};\n`;
}
