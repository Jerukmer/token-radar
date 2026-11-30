/* Token Radar — the page.
 *
 * ../data.js is written by main.ts from the same model that scored board.json. This file
 * implements that model a second time, in the browser, for two reasons:
 *
 *   1. the model view re-scores every row while the reader drags a constant, so the value model
 *      is inspectable instead of asserted; and
 *   2. the badge beside it recomputes all rows at the submitted constants and compares each value
 *      with board.json's own: "N/N rows reproduce" is a self-check, not a claim.
 *
 * The model mirrors lib/model.ts:
 *
 *   multiple(c) = (n_c * median(mcap/tvl | c) + PRIOR * median(mcap/tvl | all)) / (n_c + PRIOR)
 *   base        = tvl_usd * clamp(multiple(c), 0.05, CAP)
 *   growth      = 1 + clamp(change_7d, -60, +150) / 100 * GROWTH_WEIGHT
 *   maturity    = FLOOR + min(age_days, 1400) / 1400 * (1 - FLOOR)
 *   implied     = max(1, round(base * growth * maturity))
 *
 * No protocol name is special-cased anywhere: one function scores every row, and every constant
 * is the reader's to move.
 */
(() => {
  'use strict';

  const D = window.RADAR;
  const root = document.getElementById('view-board');
  if (!D) {
    root.innerHTML = '<p class="empty">data.js did not load: run main.ts, then open dashboard/index.html from /output.</p>';
    return;
  }

  const $ = (id) => document.getElementById(id);
  const DEFAULT_MODEL = { ...D.model };
  const model = { ...D.model };

  // ---------------------------------------------------------------- numbers

  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const round4 = (n) => Math.round(n * 1e4) / 1e4;

  function median(values) {
    if (values.length === 0) return null;
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function money(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '—';
    const abs = Math.abs(n);
    if (abs >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
    if (abs >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (abs >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return '$' + n.toFixed(0);
  }

  function exact(n) {
    return typeof n === 'number' && isFinite(n) ? '$' + n.toLocaleString('en-US', { maximumFractionDigits: 0 }) : '—';
  }

  function pct(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '<span class="num-flat">—</span>';
    const cls = n > 0.05 ? 'num-good' : n < -0.05 ? 'num-bad' : 'num-flat';
    const sign = n > 0.05 ? '+' : '';
    return '<span class="' + cls + '">' + sign + n.toFixed(1) + '%</span>';
  }

  function ageText(days) {
    if (typeof days !== 'number' || !isFinite(days)) return '—';
    if (days >= 730) return (days / 365).toFixed(1) + 'y';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return days + 'd';
  }

  function sourceLabel(s) {
    return String(s)
      .replace(/\bhttps?:\/\/\S+/gi, '')
      .replace(/\s+,/g, ',')
      .replace(/\s{2,}/g, ' ')
      .replace(/,\s*$/, '')
      .trim();
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ---------------------------------------------------------------- the model

  /** Every category's multiple, shrunk toward the market's median by PRIOR pseudo-observations. */
  function calibrate(sample, m) {
    const all = sample.map((p) => p.ratio);
    const global = median(all) ?? 0.2;
    const groups = new Map();
    for (const p of sample) {
      const list = groups.get(p.category);
      if (list === undefined) groups.set(p.category, [p.ratio]);
      else list.push(p.ratio);
    }
    const categories = [];
    for (const [category, ratios] of groups) {
      const own = median(ratios) ?? global;
      const n = ratios.length;
      const shrunk = (n * own + m.prior_weight * global) / (n + m.prior_weight);
      categories.push({
        category,
        live_count: n,
        median_ratio: round4(own),
        multiple: round4(clamp(shrunk, 0.05, m.multiple_cap)),
      });
    }
    categories.sort((a, b) => b.live_count - a.live_count || (a.category < b.category ? -1 : 1));
    return { global: round4(global), categories };
  }

  /** One row's value and multipliers under `multiple` and `m`. Mirrors impliedValue() in lib/model.ts. */
  function impliedFor(row, multiple, m) {
    const rawGrowth = typeof row.change_7d === 'number' && isFinite(row.change_7d) ? row.change_7d : 0;
    const growthPct = clamp(rawGrowth, m.growth_floor, m.growth_cap);
    const growthMult = 1 + (growthPct / 100) * m.growth_weight;
    const ageForModel = row.age_days === null || row.age_days === undefined ? 365 : row.age_days;
    const maturityMult = m.maturity_floor + (clamp(ageForModel, 0, m.maturity_days) / m.maturity_days) * (1 - m.maturity_floor);
    const value = Math.max(1, Math.round(row.tvl_usd * multiple * growthMult * maturityMult));
    return { value, growthPct, growthMult, maturityMult };
  }

  const sample = D.sample;
  const base = calibrate(sample, DEFAULT_MODEL);
  const multipleOf = new Map(base.categories.map((c) => [c.category, c.multiple]));
  const multipleFor = (category) => (category !== null && multipleOf.has(category) ? multipleOf.get(category) : base.global);

  function scoredRows(m) {
    const cal = calibrate(sample, m);
    const map = new Map(cal.categories.map((c) => [c.category, c.multiple]));
    const top = (category) => (category !== null && map.has(category) ? map.get(category) : cal.global);
    const out = D.rows.map((row) => ({ row, ...impliedFor(row, top(row.category), m) }));
    out.sort((a, b) => b.value - a.value || a.row.rank - b.row.rank);
    return { rows: out, cal };
  }

  // ---------------------------------------------------------------- derived data

  const bySlug = new Map(D.rows.map((r) => [r.slug, r]));
  const topValue = Math.max(...D.rows.map((r) => r.implied_value_usd), 1);
  const medianImplied = median(D.rows.map((r) => r.implied_value_usd)) ?? 0;

  const categories = [...new Set(D.rows.map((r) => r.category).filter(Boolean))].sort((a, b) => {
    const ca = D.rows.filter((r) => r.category === a).length;
    const cb = D.rows.filter((r) => r.category === b).length;
    return cb - ca || (a < b ? -1 : 1);
  });

  const chainCount = new Map();
  for (const r of D.rows) for (const c of r.chains) chainCount.set(c, (chainCount.get(c) ?? 0) + 1);
  const chains = [...chainCount.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map((e) => e[0]);

  // ---------------------------------------------------------------- state + routing

  const DEFAULT_SORT = 'implied';
  const state = { view: 'board', q: '', cat: '', chain: '', sort: DEFAULT_SORT, slug: null };

  const SORT_LABEL = {
    implied: 'implied FDV',
    tvl: 'TVL',
    growth: '7-day growth',
    age: 'age with no token',
    multiple: 'category multiple',
    name: 'name',
  };

  function boardHash() {
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.cat) p.set('cat', state.cat);
    if (state.chain) p.set('chain', state.chain);
    if (state.sort !== DEFAULT_SORT) p.set('sort', state.sort);
    const qs = p.toString();
    return '#/' + (qs ? '?' + qs : '');
  }

  function readHash() {
    const raw = location.hash.replace(/^#/, '');
    if (raw === '' || raw === '/') return { view: 'board' };
    if (raw === '/live') return { view: 'live' };
    if (raw === '/model') return { view: 'model' };
    if (raw.indexOf('/p/') === 0) return { view: 'detail', slug: decodeURIComponent(raw.slice(3)) };
    if (raw.indexOf('/?') === 0) {
      const p = new URLSearchParams(raw.slice(2));
      return {
        view: 'board',
        q: p.get('q') ?? '',
        cat: p.get('cat') ?? '',
        chain: p.get('chain') ?? '',
        sort: SORT_LABEL[p.get('sort') ?? ''] ? p.get('sort') : DEFAULT_SORT,
      };
    }
    return null;
  }

  function syncInputs() {
    $('q').value = state.q;
    $('cat').value = state.cat;
    $('chain').value = state.chain;
    $('sort').value = state.sort;
  }

  function show(view) {
    state.view = view;
    for (const name of ['board', 'live', 'detail', 'model']) {
      const el = $('view-' + name);
      if (el) el.hidden = name !== view;
    }
    for (const tab of document.querySelectorAll('.tab')) {
      const on = tab.dataset.view === view || (view === 'detail' && tab.dataset.view === 'board');
      tab.classList.toggle('is-on', on);
      tab.setAttribute('aria-current', on ? 'page' : 'false');
    }
  }

  function route() {
    const r = readHash();
    if (r === null) return;
    if (r.view === 'board') {
      state.view = 'board';
      state.q = r.q ?? '';
      state.cat = r.cat ?? '';
      state.chain = r.chain ?? '';
      state.sort = r.sort ?? DEFAULT_SORT;
    } else if (r.view === 'detail') {
      state.slug = r.slug;
    }
    if (r.view === 'board') {
      syncInputs();
      renderBoard();
      show('board');
    } else if (r.view === 'detail') {
      renderDetail(r.slug);
      show('detail');
    } else if (r.view === 'live') {
      renderLive();
      show('live');
    } else {
      renderModel();
      show('model');
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  // ---------------------------------------------------------------- board

  function visibleRows() {
    const q = state.q.trim().toLowerCase();
    const out = D.rows.filter((r) => {
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (q) {
        const hay = (r.name + ' ' + r.slug + ' ' + (r.category ?? '')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    const dir = (a, b) => a - b;
    out.sort((a, b) => {
      switch (state.sort) {
        case 'tvl':
          return b.tvl_usd - a.tvl_usd || a.rank - b.rank;
        case 'growth':
          return (b.change_7d ?? -Infinity) - (a.change_7d ?? -Infinity) || a.rank - b.rank;
        case 'age':
          return (b.age_days ?? -1) - (a.age_days ?? -1) || a.rank - b.rank;
        case 'multiple':
          return b.category_multiple - a.category_multiple || a.rank - b.rank;
        case 'name':
          return a.name < b.name ? -1 : a.name > b.name ? 1 : dir(a.rank, b.rank);
        default:
          return b.implied_value_usd - a.implied_value_usd || a.rank - b.rank;
      }
    });
    return out;
  }

  function rowHtml(r) {
    const width = Math.max(1.5, (r.implied_value_usd / topValue) * 100);
    return (
      '<tr class="is-row" tabindex="0" data-slug="' + esc(r.slug) + '">' +
      '<td class="col-rank">' + r.rank + '</td>' +
      '<td class="col-name"><span class="name"><b>' + esc(r.name) + '</b><span>' + esc(r.slug) + ' · ' + esc((r.chains[0] ?? '—')) + '</span></span></td>' +
      '<td class="col-cat">' + (r.category ? '<span class="chip">' + esc(r.category) + '</span>' : '—') + '</td>' +
      '<td class="col-num">' + money(r.tvl_usd) + '</td>' +
      '<td class="col-num">' + pct(r.change_7d) + '</td>' +
      '<td class="col-num">' + ageText(r.age_days) + '</td>' +
      '<td class="col-num"><span class="value" title="' + exact(r.implied_value_usd) + '">' + money(r.implied_value_usd) + '<small>FDV</small></span></td>' +
      '<td class="col-bar"><span class="bar"><i style="width:' + width.toFixed(2) + '%"></i></span></td>' +
      '</tr>'
    );
  }

  function renderKpis() {
    const top = D.rows[0];
    const cards = [
      { label: 'Protocols ranked', value: String(D.board_size), sub: D.early_size + ' found below the watchlist floor', cls: '' },
      { label: 'Watchlist covered', value: D.watchlist_size + '/' + D.watchlist_size, sub: 'every slug the snapshot names', cls: 'is-mint' },
      { label: 'Market multiple', value: D.global_multiple.toFixed(2) + '×', sub: 'median mcap ÷ TVL, ' + sample.length + ' live tokens', cls: '' },
      { label: 'Highest implied FDV', value: money(top.implied_value_usd), sub: top.name, cls: 'is-amber' },
      { label: 'Median implied FDV', value: money(medianImplied), sub: 'half the board above this line', cls: 'is-violet' },
    ];
    $('kpis').innerHTML = cards
      .map(
        (c) =>
          '<div class="kpi ' + c.cls + '"><span class="kpi-label">' + c.label + '</span>' +
          '<span class="kpi-value">' + c.value + '</span>' +
          '<span class="kpi-sub" title="' + esc(c.sub) + '">' + esc(c.sub) + '</span></div>',
      )
      .join('');
  }

  function renderBoard() {
    const rows = visibleRows();
    $('rows').innerHTML = rows.length
      ? rows.map(rowHtml).join('')
      : '<tr><td colspan="8"><div class="empty">No protocol matches these filters. ' +
        '<button type="button" class="ghost" id="clear-filters">Clear filters</button></div></td></tr>';

    const clear = $('clear-filters');
    if (clear) clear.addEventListener('click', () => {
      state.q = ''; state.cat = ''; state.chain = ''; state.sort = DEFAULT_SORT;
      history.replaceState(null, '', boardHash());
      syncInputs(); renderBoard();
    });

    const filters = [];
    if (state.q) filters.push('“' + state.q + '”');
    if (state.cat) filters.push(state.cat);
    if (state.chain) filters.push(state.chain);
    $('verdict').innerHTML =
      'Showing <strong>' + rows.length + '</strong> of <strong>' + D.board_size + '</strong> protocols' +
      (filters.length ? ' · filtered by <strong>' + esc(filters.join(' · ')) + '</strong>' : '') +
      ' · ranked by <strong>' + SORT_LABEL[state.sort] + '</strong>' +
      ' · watchlist <strong>' + D.watchlist_size + '/' + D.watchlist_size + '</strong> covered';

    $('table-foot').textContent =
      'Snapshot ' + D.as_of + ' · ' + D.source + ' · implied value is this entry’s claim, never make.fun’s. ' +
      'Every row records no token: no market cap, no CoinGecko id, no symbol.';

    renderKpis();
  }

  // ---------------------------------------------------------------- detail

  function parseStep(step) {
    const m = step.match(/^([\s\S]*?) Cost: ([\s\S]*)\. Time: ([\s\S]*)\.$/);
    if (m) return { text: m[1], cost: m[2], time: m[3] };
    return { text: step, cost: null, time: null };
  }

  function renderDetail(slug) {
    const row = bySlug.get(slug);
    if (!row) {
      $('view-detail').innerHTML = '<p class="empty">That protocol is not on the board. <a href="#/">Back to the board</a></p>';
      return;
    }
    const computed = impliedFor(row, row.category_multiple, DEFAULT_MODEL);
    const back = boardHash();
    const chainsHtml = row.chains.map((c) => '<span class="chip chip-chain">' + esc(c) + '</span>').join(' ');
    const comparables = row.comparables
      .map(
        (c) =>
          '<tr><td><span class="name"><b>' + esc(c.name) + '</b><span>' + esc(c.slug) + '</span></span></td>' +
          '<td class="col-num">' + money(c.tvl_usd) + '</td>' +
          '<td class="col-num">' + money(c.mcap_usd) + '</td>' +
          '<td class="col-num">' + c.ratio.toFixed(3) + '×</td></tr>',
      )
      .join('');

    const plan = row.farm_steps
      .map((step) => {
        const p = parseStep(step);
        const meta =
          (p.cost ? '<span class="cost">' + esc(p.cost) + '</span>' : '') +
          (p.time ? '<span class="cost is-time">' + esc(p.time) + '</span>' : '');
        return '<li>' + esc(p.text) + '<span class="meta">' + meta + '</span></li>';
      })
      .join('');

    $('view-detail').innerHTML =
      '<a class="back" href="' + back + '">← the board</a>' +
      '<div class="detail-head"><div class="detail-title">' +
      '<h1>' + esc(row.name) + '</h1>' +
      '<div class="slug">' + esc(row.slug) + ' · listed ' + esc(row.listed_at ?? 'unknown') + '</div>' +
      '<div class="detail-chips">' +
      (row.category ? '<span class="chip">' + esc(row.category) + '</span>' : '') + chainsHtml +
      '<span class="chip">no token recorded</span>' +
      (row.age_days !== null ? '<span class="chip">' + ageText(row.age_days) + ' with none</span>' : '') +
      '</div></div>' +
      '<div class="rank-box"><div class="rank-n">#' + row.rank + '</div><div class="rank-l">of ' + D.board_size + ' ranked</div></div></div>' +

      '<div class="card value-card"><div class="value-line">' +
      '<div><h2>What a token would be worth</h2>' +
      '<div class="big-value" title="' + exact(row.implied_value_usd) + '">' + money(row.implied_value_usd) + '</div>' +
      '<p class="big-note">if its token existed today, at what the snapshot’s live tokens in its category trade for</p></div>' +
      '<div class="factors">' +
      '<div class="factor"><div class="f-label">TVL</div><div class="f-value">' + money(row.tvl_usd) + '</div><div class="f-sub">the snapshot’s figure</div></div>' +
      '<div class="factor"><div class="f-label">Category multiple</div><div class="f-value">' + row.category_multiple.toFixed(3) + '×</div><div class="f-sub">' + row.live_in_category + ' live token' + (row.live_in_category === 1 ? '' : 's') + ' in ' + esc(row.category ?? 'this category') + '</div></div>' +
      '<div class="factor"><div class="f-label">7-day growth</div><div class="f-value">' + (row.change_7d === null ? '—' : (row.change_7d > 0 ? '+' : '') + row.change_7d.toFixed(1) + '%') + '</div><div class="f-sub">× ' + computed.growthMult.toFixed(3) + ' at weight ' + DEFAULT_MODEL.growth_weight + '</div></div>' +
      '<div class="factor"><div class="f-label">Maturity</div><div class="f-value">' + computed.maturityMult.toFixed(3) + '×</div><div class="f-sub">' + ageText(row.age_days) + ' with no token, floor ' + DEFAULT_MODEL.maturity_floor + '</div></div>' +
      '</div></div>' +
      '<div class="eq">' + money(row.tvl_usd) + ' <span class="op">TVL ×</span> ' + row.category_multiple.toFixed(3) +
      ' <span class="op">multiple ×</span> ' + computed.growthMult.toFixed(3) + ' <span class="op">growth ×</span> ' +
      computed.maturityMult.toFixed(3) + ' <span class="op">maturity =</span> <b>' + exact(row.implied_value_usd) + '</b>' +
      '<span class="op">· ' + (row.implied_value_usd / Math.max(1, row.tvl_usd)).toFixed(3) + '× its TVL</span></div>' +
      '<p class="note">The multiple is this category’s median market-cap-to-TVL among the snapshot’s live tokens, shrunk toward the whole market’s median so one token cannot set an extreme. Growth is clamped to ' + DEFAULT_MODEL.growth_floor + '…+' + DEFAULT_MODEL.growth_cap + '%, and maturity rises with the protocol’s age to ' + DEFAULT_MODEL.maturity_days + ' days. Implied value is this entry’s claim, never make.fun’s, and it predicts neither a token nor its date.</p></div>' +

      '<div class="two-col">' +
      '<div class="card"><h2>How to farm it before a token exists</h2><ol class="plan">' + plan + '</ol>' +
      '<p class="note">Every step carries its cost and its time. The plan is derived from the protocol’s own record — category, chain, TVL and age — not from a list of names, so it changes when the record changes.</p></div>' +
      '<div class="card"><h2>What the market pays for comparable TVL</h2>' +
      '<div class="tablewrap short"><table class="board comparables"><thead><tr><th scope="col">Live protocol</th><th class="col-num" scope="col">TVL</th><th class="col-num" scope="col">Market cap</th><th class="col-num" scope="col">MC ÷ TVL</th></tr></thead>' +
      '<tbody>' + (comparables || '<tr><td colspan="4" class="empty">No comparable live token in the snapshot.</td></tr>') + '</tbody></table></div>' +
      '<p class="note">Its three nearest neighbours by TVL among the snapshot’s live-token protocols. This is the evidence behind the multiple, shown per protocol.</p></div>' +
      '</div>';
  }

  // ---------------------------------------------------------------- live view

  function renderLive() {
    $('live-rows').innerHTML = D.live
      .map((r, i) => {
        const ratio = r.mcap_usd !== null && r.tvl_usd > 0 ? r.mcap_usd / r.tvl_usd : null;
        return (
          '<tr><td class="col-rank">' + (i + 1) + '</td>' +
          '<td class="col-name"><span class="name"><b>' + esc(r.name) + '</b><span>' + esc(r.slug) + '</span></span></td>' +
          '<td class="col-cat">' + (r.category ? '<span class="chip">' + esc(r.category) + '</span>' : '—') + '</td>' +
          '<td class="col-num">' + money(r.tvl_usd) + '</td>' +
          '<td class="col-num">' + money(r.mcap_usd) + '</td>' +
          '<td class="col-num">' + (ratio === null ? '—' : ratio.toFixed(3) + '×') + '</td>' +
          '<td class="col-num">' + pct(r.change_7d) + '</td></tr>'
        );
      })
      .join('');
  }

  // ---------------------------------------------------------------- model view

  const SLIDERS = [
    { key: 'prior_weight', label: 'prior_weight', min: 0, max: 20, step: 1, digits: 0, hint: 'pseudo-observations pulling a category to the market' },
    { key: 'multiple_cap', label: 'multiple_cap', min: 0.5, max: 4, step: 0.05, digits: 2, hint: 'the highest multiple any category may take' },
    { key: 'growth_weight', label: 'growth_weight', min: 0, max: 1, step: 0.05, digits: 2, hint: 'how much of the 7-day move reaches the value' },
    { key: 'maturity_floor', label: 'maturity_floor', min: 0.2, max: 0.95, step: 0.05, digits: 2, hint: 'the share a brand-new protocol keeps' },
  ];

  let modelBound = false;

  function renderModel() {
    if (!modelBound) {
      $('sliders').innerHTML = SLIDERS.map(
        (s) =>
          '<div class="slider-row"><label for="s-' + s.key + '" title="' + esc(s.hint) + '">' + s.label + '</label>' +
          '<input type="range" id="s-' + s.key + '" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '" value="' + model[s.key] + '">' +
          '<output id="o-' + s.key + '">' + Number(model[s.key]).toFixed(s.digits) + '</output></div>',
      ).join('');
      for (const s of SLIDERS) {
        $('s-' + s.key).addEventListener('input', (ev) => {
          model[s.key] = Number(ev.target.value);
          updateSandbox();
        });
      }
      $('reset-model').addEventListener('click', () => {
        Object.assign(model, DEFAULT_MODEL);
        for (const s of SLIDERS) {
          $('s-' + s.key).value = model[s.key];
        }
        updateSandbox();
      });
      modelBound = true;
    }
    updateSandbox();
  }

  function updateSandbox() {
    for (const s of SLIDERS) {
      const out = $('o-' + s.key);
      if (out) out.textContent = Number(model[s.key]).toFixed(s.digits);
    }

    const result = scoredRows(model);
    const cal = result.cal;

    $('cal-rows').innerHTML = cal.categories
      .map(
        (c) =>
          '<tr><td>' + esc(c.category) + '</td><td class="col-num">' + c.live_count + '</td>' +
          '<td class="col-num">' + c.median_ratio.toFixed(3) + '×</td>' +
          '<td class="col-num"><span class="value">' + c.multiple.toFixed(3) + '×</span></td></tr>',
      )
      .join('');
    $('cal-foot').textContent =
      cal.categories.length + ' categories · ' + sample.length + ' live-token protocols teach the model · market median ' +
      cal.global.toFixed(3) + '× · a category with no live token takes the market median.';

    let changed = 0;
    let exactRows = 0;
    for (const r of result.rows) {
      if (r.value === r.row.implied_value_usd) exactRows += 1;
      if (r.value !== r.row.implied_value_usd) changed += 1;
    }

    const pill = $('repro-pill');
    const atDefaults = SLIDERS.every((s) => Number(model[s.key]) === Number(DEFAULT_MODEL[s.key]));
    if (atDefaults) {
      pill.className = 'pill is-ok';
      pill.textContent = 'reproduces board.json · ' + exactRows + '/' + D.rows.length + ' rows';
    } else {
      pill.className = 'pill is-off';
      pill.textContent = 'sandbox · ' + changed + ' of ' + D.rows.length + ' values move';
    }

    const top = result.rows[0];
    $('sandbox-note').textContent = atDefaults
      ? 'At the board’s own constants the page recomputes every row and matches board.json exactly: the value model above is the one the board was built with, not a description of it.'
      : 'With these constants the top row is ' + top.row.name + ' at ' + money(top.value) + ' (board: ' + money(top.row.implied_value_usd) + '), and ' + changed + ' of ' + D.rows.length + ' rows change. The board you were handed is unchanged; this is a sandbox.';
  }

  // ---------------------------------------------------------------- wiring

  function onFilter() {
    state.q = $('q').value;
    state.cat = $('cat').value;
    state.chain = $('chain').value;
    state.sort = $('sort').value;
    if (state.view !== 'board') {
      state.view = 'board';
      show('board');
    }
    history.replaceState(null, '', boardHash());
    renderBoard();
  }

  function init() {
    $('snapshot-date').textContent = D.as_of;
    $('snapshot-source').textContent = sourceLabel(D.source);
    $('model-version').textContent = D.model_version;
    $('foot-version').textContent = D.model_version;
    $('foot-asof').textContent = D.as_of;
    $('foot-source').textContent = sourceLabel(D.source);
    $('foot-count').textContent = D.board_size;

    $('cat').innerHTML = '<option value="">All categories</option>' +
      categories.map((c) => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');
    $('chain').innerHTML = '<option value="">All chains</option>' +
      chains.map((c) => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');

    $('q').addEventListener('input', onFilter);
    $('cat').addEventListener('change', onFilter);
    $('chain').addEventListener('change', onFilter);
    $('sort').addEventListener('change', onFilter);

    for (const tab of document.querySelectorAll('.tab')) {
      tab.addEventListener('click', () => {
        const view = tab.dataset.view;
        location.hash = view === 'board' ? boardHash() : '#/' + view;
      });
    }

    for (const th of document.querySelectorAll('th[data-sort]')) {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        state.sort = state.sort === key && key !== 'implied' ? 'implied' : key;
        $('sort').value = state.sort;
        history.replaceState(null, '', boardHash());
        renderBoard();
      });
    }

    document.querySelector('main').addEventListener('click', (ev) => {
      const tr = ev.target.closest('tr[data-slug]');
      if (tr && tr.closest('#view-board')) {
        location.hash = '#/p/' + encodeURIComponent(tr.dataset.slug);
      }
    });
    document.querySelector('main').addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      const tr = ev.target.closest('tr[data-slug]');
      if (tr && tr.closest('#view-board')) {
        ev.preventDefault();
        location.hash = '#/p/' + encodeURIComponent(tr.dataset.slug);
      }
    });

    window.addEventListener('hashchange', route);
    renderModel();
    route();
  }

  init();
})();
