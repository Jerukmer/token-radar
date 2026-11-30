/* Launch Radar: the page re-runs the model on the rows it was handed. No network, no framework. */
(() => {
  'use strict';
  const D = window.RADAR;
  const $ = (id) => document.getElementById(id);
  const rows = D.rows;
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const model = D.model;
  const fit = D.fit;
  const ev = D.evidence;
  const od = D.odds_model;

  /* ------------------------------------------------------------ format */
  const nf = new Intl.NumberFormat('en-US');
  const money = (n) => {
    const a = Math.abs(n);
    if (a >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + (n / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K';
    return '$' + Math.round(n);
  };
  const exact = (n) => '$' + nf.format(Math.round(n));
  const pct = (n) => (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  const xf = (n) => n.toFixed(2) + '\u00d7';
  const age = (d) => {
    if (d === null || d === undefined) return '\u2014';
    if (d < 120) return Math.round(d) + ' d';
    if (d < 730) return (d / 365).toFixed(1) + ' yr';
    return Math.round(d / 365) + ' yr';
  };
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sourceLabel = (s) =>
    String(s).replace(/\bhttps?:\/\/\S+/gi, '').replace(/\s{2,}/g, ' ').replace(/[,·]\s*$/, '').trim();

  /* ------------------------------------------------------------ the model, again */
  const effectOf = new Map(fit.categories.map((c) => [c.category, c.effect]));
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  function multipleFor(r) {
    const effect = effectOf.get(r.category ?? 'Uncategorised') ?? 0;
    return clamp(Math.exp(fit.intercept + fit.slope * (Math.log10(r.tvl_usd) - 9) + effect), model.multiple_floor, model.multiple_cap);
  }
  function impliedFor(r) {
    const g = clamp(r.change_7d === null ? 0 : r.change_7d, model.growth_floor, model.growth_cap);
    const gm = 1 + (g / 100) * model.growth_weight;
    const a = r.age_days === null ? 365 : r.age_days;
    const mm = model.maturity_floor + (clamp(a, 0, model.maturity_days) / model.maturity_days) * (1 - model.maturity_floor);
    return Math.max(1, Math.round(r.tvl_usd * multipleFor(r) * gm * mm));
  }
  function oddsFor(r) {
    if (r.age_days === null) return 0.5;
    const f = (t) => 1 - Math.exp(-Math.pow(t / od.weibull_lambda, od.weibull_k));
    const now = f(r.age_days);
    const later = f(r.age_days + D.horizon_months * 30.44);
    return clamp((later - now) / Math.max(1e-6, 1 - now), 0.01, 0.95);
  }
  function fnv(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  /* Refit the value model on the live-token sample this page was handed: the same OLS and the
     same four-observation shrinkage the program ran. It is the page's own derivation check. */
  function refitValue() {
    const pts = D.sample;
    const xs = pts.map((p) => Math.log10(p.tvl_usd) - 9);
    const ys = pts.map((p) => Math.log(p.ratio));
    const n = xs.length;
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    let sxx = 0;
    let sxy = 0;
    for (let i = 0; i < n; i++) {
      sxx += (xs[i] - mx) ** 2;
      sxy += (xs[i] - mx) * (ys[i] - my);
    }
    const slope = sxx === 0 ? 0 : sxy / sxx;
    const intercept = my - slope * mx;
    const per = new Map();
    pts.forEach((p, i) => {
      const list = per.get(p.category) ?? [];
      list.push(ys[i] - (intercept + slope * xs[i]));
      per.set(p.category, list);
    });
    const med = (v) => {
      const s = [...v].sort((a, b) => a - b);
      const m = s.length >> 1;
      return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
    };
    const cat = new Map();
    for (const [k, v] of per) cat.set(k, (v.length / (v.length + 4)) * med(v));
    let delta = Math.max(Math.abs(intercept - fit.intercept), Math.abs(slope - fit.slope));
    for (const c of fit.categories) delta = Math.max(delta, Math.abs((cat.get(c.category) ?? 0) - c.effect));
    return { n, delta, cats: cat.size, a: intercept, b: slope };
  }
  const refit = refitValue();
  const fitOk = refit.delta < 1e-3;
  const dTxt = fitOk ? 'max \u0394 ' + refit.delta.toExponential(1) : 'MISMATCH \u0394 ' + refit.delta.toExponential(2);

  /* ------------------------------------------------------------ kpis + ledger */
  const vl = ev.specs[2] || ev.specs[1];
  const flat = ev.specs[0];
  const kpi = (label, value, sub, cls) =>
    '<div class="kpi ' + (cls || '') + '"><div class="k-label">' + label + '</div><div class="k-value">' + value + '</div><div class="k-sub">' + sub + '</div></div>';

  $('kpis').innerHTML =
    kpi('Ranked pre-token', D.board_size, D.watchlist_size + ' watchlist + ' + D.early_size + ' early below the floor') +
    kpi('Implied value, summed', money(D.total_implied_usd), 'rank 1 ' + esc(rows[0].name) + ' ' + money(rows[0].implied_value_usd), 'is-amber') +
    kpi('Out-of-sample miss', '\u00d7' + vl.leave_out_x, 'vs \u00d7' + flat.leave_out_x + ' flat \u00b7 ' + ev.leave_out_n + ' held out', 'is-green') +
    kpi('Token odds, Brier', od.brier.toFixed(4), 'vs ' + od.base_brier.toFixed(4) + ' base \u00b7 ' + D.horizon_months + '-month', 'is-blue') +
    kpi('Range honesty', Math.round(ev.range.p25_p75_cover * 100) + '%', 'P25\u2013P75 \u00b7 ' + Math.round(ev.range.p10_p90_cover * 100) + '% in P10\u2013P90') +
    kpi('Watchlist ranked', D.accounting.ranked_watchlist + ' / ' + D.watchlist_size, 'the floor, never the ceiling', 'is-green');

  const ac = D.accounting;
  $('ledger-line').textContent =
    ac.total + ' protocols in exactly one group: ' + ac.ranked + ' ranked as pre-token, ' + (ac.token_priced + ac.token_nocap) + ' record a token, ' + ac.set_aside + " set aside by the house's own rules.";
  const laneColor = {
    ranked: 'var(--amber)',
    set_bridge: '#5b7085',
    set_staking: '#48596b',
    set_cex: '#3a4a5a',
    set_versioned: '#2e3d4c',
    set_wrapped: '#26343f',
    token_priced: 'var(--blue)',
    token_nocap: '#2a4358',
  };
  $('stack').innerHTML = ac.lanes
    .filter((l) => l.n > 0)
    .map((l) => '<span style="width:' + ((l.n / ac.total) * 100).toFixed(3) + '%;background:' + (laneColor[l.key] || '#333') + '" title="' + esc(l.label) + ': ' + l.n + '"></span>')
    .join('');
  $('lane-chips').innerHTML = ac.lanes
    .filter((l) => l.n > 0)
    .map((l) => '<span class="chip" title="' + esc(l.note) + '"><i style="background:' + (laneColor[l.key] || '#333') + '"></i>' + esc(l.label) + ' <b>' + l.n + '</b></span>')
    .join('');

  /* ------------------------------------------------------------ integrity, computed here */
  let reproduced = 0;
  let ranksOk = true;
  let valuesOk = true;
  let sum = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (impliedFor(r) === r.implied_value_usd) reproduced++;
    if (r.rank !== i + 1) ranksOk = false;
    if (i > 0 && r.implied_value_usd > rows[i - 1].implied_value_usd) valuesOk = false;
    sum += r.implied_value_usd;
  }
  const hash = fnv(JSON.stringify(rows));
  const wl = rows.filter((r) => r.watch).length;
  const bits = [
    '<span><b>' + reproduced + '</b> / ' + rows.length + ' rows recomputed here</span>',
    '<span><b>' + (ranksOk ? 'ranks 1\u2013' + rows.length : 'ranks broken') + '</b> ' + (valuesOk ? '\u00b7 values never rise' : '\u00b7 values rise') + '</span>',
    '<span>total <b>' + (sum === D.total_implied_usd ? 'equal ' + money(sum) : 'DIFFERS') + '</b></span>',
    '<span>checksum <b>' + hash + '</b> ' + (hash === D.checksum ? '= main.ts' : '\u2260 main.ts') + '</span>',
    '<span>value fit <b>' + (fitOk ? 'refit here, ' + dTxt : dTxt) + '</b> on ' + refit.n + ' live rows</span>',
    '<span>watchlist <b>' + wl + ' of ' + D.watchlist_size + '</b></span>',
    '<span>ledger <b>' + ac.total + ' of ' + ac.total + '</b> protocols</span>',
  ];
  $('integrity').innerHTML = bits.join('');
  if (reproduced !== rows.length || hash !== D.checksum || !fitOk) $('integrity').classList.add('bad');

  /* ------------------------------------------------------------ board */
  const cats = [...new Set(rows.map((r) => r.category ?? 'Uncategorised'))].sort();
  const chains = [...new Set(rows.flatMap((r) => r.chains))].sort();
  $('cat').innerHTML = '<option value="">All categories</option>' + cats.map((c) => '<option>' + esc(c) + '</option>').join('');
  $('chain').innerHTML = '<option value="">All chains</option>' + chains.map((c) => '<option>' + esc(c) + '</option>').join('');

  let tier = 'all';
  $('tiers').innerHTML =
    '<button type="button" class="is-on" data-tier="all">All <b>' + rows.length + '</b></button>' +
    '<button type="button" data-tier="watch">Watchlist <b>' + wl + '</b></button>' +
    '<button type="button" data-tier="early">Early <b>' + (rows.length - wl) + '</b></button>';

  const state = { q: '', cat: '', chain: '', sort: 'implied' };
  const maxOdds = Math.max(...rows.map((r) => r.odds));

  function filtered() {
    const q = state.q.trim().toLowerCase();
    let out = rows.filter((r) => {
      if (tier === 'watch' && !r.watch) return false;
      if (tier === 'early' && r.watch) return false;
      if (state.cat && (r.category ?? 'Uncategorised') !== state.cat) return false;
      if (state.chain && !r.chains.includes(state.chain)) return false;
      if (q && !(r.name + ' ' + r.slug + ' ' + (r.category ?? '') + ' ' + r.chains.join(' ')).toLowerCase().includes(q)) return false;
      return true;
    });
    const key = {
      implied: (r) => r.rank,
      odds: (r) => r.odds,
      tvl: (r) => r.tvl_usd,
      growth: (r) => r.change_7d ?? -999,
      age: (r) => r.age_days ?? -1,
      multiple: (r) => r.multiple,
      name: (r) => r.name.toLowerCase(),
    }[state.sort];
    out = out.slice().sort((a, b) => {
      if (state.sort === 'implied') return a.rank - b.rank;
      if (state.sort === 'name') return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;
      return key(b) - key(a);
    });
    return out;
  }

  function renderBoard() {
    const list = filtered();
    $('rows').innerHTML = list
      .map((r) => {
        const w = Math.max(3, Math.round((r.odds / maxOdds) * 100));
        return (
          '<tr data-slug="' + esc(r.slug) + '">' +
          '<td class="rank">' + r.rank + '</td>' +
          '<td><div class="name"><b>' + esc(r.name) + (r.watch ? '<span class="tag">watchlist</span>' : '') + '</b><span>' + esc(r.category ?? 'Uncategorised') + ' \u00b7 ' + esc(r.chains.slice(0, 2).join(', ') || 'no chain') + '</span></div></td>' +
          '<td class="c-num">' + money(r.tvl_usd) + '</td>' +
          '<td class="c-num ' + (r.change_7d === null ? 'muted' : r.change_7d >= 0 ? 'up' : 'down') + '">' + (r.change_7d === null ? '\u2014' : pct(r.change_7d)) + '</td>' +
          '<td class="c-num">' + age(r.age_days) + '</td>' +
          '<td class="c-num"><span class="odds"><span class="ob"><i style="width:' + w + '%"></i></span>' + Math.round(r.odds * 100) + '%</span></td>' +
          '<td class="c-num value">' + money(r.implied_value_usd) + '</td>' +
          '<td class="c-num range">' + money(r.implied_low_usd) + '\u2013' + money(r.implied_high_usd) + '</td>' +
          '<td class="c-num plan"><b>' + exact(r.plan.cost_usd) + '</b> \u00b7 ' + r.plan.hours.toFixed(1) + 'h</td>' +
          '</tr>'
        );
      })
      .join('');
    $('board-foot').textContent =
      list.length + ' of ' + rows.length + ' rows \u00b7 ' + money(list.reduce((a, r) => a + r.implied_value_usd, 0)) + ' of ' + money(D.total_implied_usd) + ' implied \u00b7 sorted by ' + $('sort').selectedOptions[0].text.toLowerCase() + ' \u00b7 click a row for its plan';
  }

  $('rows').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-slug]');
    if (tr) location.hash = '#/p/' + tr.dataset.slug;
  });
  $('q').addEventListener('input', (e) => {
    state.q = e.target.value;
    renderBoard();
  });
  $('cat').addEventListener('change', (e) => {
    state.cat = e.target.value;
    renderBoard();
  });
  $('chain').addEventListener('change', (e) => {
    state.chain = e.target.value;
    renderBoard();
  });
  $('sort').addEventListener('change', (e) => {
    state.sort = e.target.value;
    renderBoard();
  });
  $('tiers').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tier]');
    if (!b) return;
    tier = b.dataset.tier;
    $('tiers').querySelectorAll('button').forEach((x) => x.classList.toggle('is-on', x === b));
    renderBoard();
  });

  /* ------------------------------------------------------------ live */
  $('live-rows').innerHTML = D.live
    .map(
      (r, i) =>
        '<tr><td class="rank">' + (i + 1) + '</td><td><div class="name"><b>' + esc(r.name) + '</b><span>' + esc(r.slug) + '</span></div></td><td class="muted">' + esc(r.category ?? 'Uncategorised') + '</td><td class="c-num">' + money(r.tvl_usd) + '</td><td class="c-num">' + money(r.mcap_usd ?? 0) + '</td><td class="c-num">' + ((r.mcap_usd ?? 0) / Math.max(1, r.tvl_usd)).toFixed(2) + '\u00d7</td><td class="c-num ' + (r.change_7d === null ? 'muted' : r.change_7d >= 0 ? 'up' : 'down') + '">' + (r.change_7d === null ? '\u2014' : pct(r.change_7d)) + '</td></tr>',
    )
    .join('');
  $('live-foot').textContent = D.live.length + ' live-token protocols by market cap \u00b7 the fit reads ' + D.sample.length + ' usable mcap/TVL observations from the snapshot';

  /* ------------------------------------------------------------ detail */
  function parseStep(step) {
    const m = step.match(/^([\s\S]*?) Cost: ([\s\S]*)\. Time: ([\s\S]*)\.$/);
    return m ? { text: m[1], cost: m[2], time: m[3] } : { text: step, cost: null, time: null };
  }

  function renderDetail(slug) {
    const r = bySlug.get(slug);
    const host = $('view-detail');
    if (!r) {
      host.innerHTML = '<p class="note">That protocol is not on the board. <a class="back" href="#/">Back to the board</a></p>';
      return;
    }
    const m = multipleFor(r);
    const comp = r.comparables
      .map(
        (c) =>
          '<tr><td>' + esc(c.name) + '<span class="muted"> ' + esc(c.slug) + '</span></td><td class="n">' + money(c.tvl_usd) + '</td><td class="n">' + money(c.mcap_usd) + '</td><td class="n">' + c.ratio.toFixed(2) + '\u00d7</td></tr>',
      )
      .join('');
    const steps = r.farm_steps
      .map((s) => {
        const p = parseStep(s);
        return '<li>' + esc(p.text) + '<div class="meta">' + (p.cost ? '<span>' + esc(p.cost) + '</span>' : '') + (p.time ? '<span>' + esc(p.time) + '</span>' : '') + '</div></li>';
      })
      .join('');
    host.innerHTML =
      '<div class="detail-head"><div class="detail-title"><a class="back" href="#/">\u2190 the board</a><h1>' + esc(r.name) + (r.watch ? '<span class="tag">watchlist</span>' : '<span class="tag early">early</span>') + '</h1><p>' + esc(r.category ?? 'Uncategorised') + ' \u00b7 ' + esc(r.chains.join(', ') || 'no chain') + ' \u00b7 rank ' + r.rank + ' of ' + rows.length + ' \u00b7 ' + age(r.age_days) + ' with no token</p></div><span class="pill"><span class="dot"></span>model ' + esc(D.model_version) + '</span></div>' +
      '<div class="detail-hero">' +
      '<div class="card"><h2>What a token would be worth</h2><div class="big" title="' + exact(r.implied_value_usd) + '">' + money(r.implied_value_usd) + '</div><p class="note">if it existed today \u00b7 printed range ' + money(r.implied_low_usd) + '\u2013' + money(r.implied_high_usd) + '</p>' +
      '<div class="factors">' +
      '<div class="factor"><div class="fl">TVL</div><div class="fv">' + money(r.tvl_usd) + '</div><div class="fs">the snapshot\u2019s figure</div></div>' +
      '<div class="factor"><div class="fl">Multiple</div><div class="fv">' + m.toFixed(3) + '\u00d7</div><div class="fs">size curve + ' + esc(r.category ?? 'market') + '</div></div>' +
      '<div class="factor"><div class="fl">7-day growth</div><div class="fv">' + (r.change_7d === null ? '\u2014' : pct(r.change_7d)) + '</div><div class="fs">\u00d7 ' + r.growth_multiplier.toFixed(3) + ' at weight ' + model.growth_weight + '</div></div>' +
      '<div class="factor"><div class="fl">Maturity</div><div class="fv">' + r.maturity_multiplier.toFixed(3) + '\u00d7</div><div class="fs">' + age(r.age_days) + ', floor ' + model.maturity_floor + '</div></div>' +
      '</div>' +
      '<div class="eq">' + money(r.tvl_usd) + ' TVL \u00d7 ' + m.toFixed(3) + ' multiple \u00d7 ' + r.growth_multiplier.toFixed(3) + ' growth \u00d7 ' + r.maturity_multiplier.toFixed(3) + ' maturity = <b>' + exact(r.implied_value_usd) + '</b></div></div>' +
      '<div class="card"><h2>The peers\u2019 record</h2><div class="big">' + Math.round(r.odds * 100) + '%<small> chance a token appears in ' + D.horizon_months + ' months</small></div><p class="note">' + age(r.age_days) + ' with no token; the fitted curve of ' + od.n + ' held-out protocols gives ' + (r.odds * 100).toFixed(1) + '% for the next ' + D.horizon_months + ' months.</p>' +
      '<div class="eq">plan cash <b>' + exact(r.plan.cost_usd) + '</b> \u00b7 capital ' + exact(r.plan.capital_usd) + ' + gas ' + exact(r.plan.gas_usd) + ' + fee ' + exact(r.plan.fee_usd) + ' \u00b7 <b>' + r.plan.hours.toFixed(1) + 'h</b> \u00b7 hold ' + r.plan.hold_days + ' days</div>' +
      '<table class="mini"><thead><tr><th>Comparable</th><th class="n">TVL</th><th class="n">Market cap</th><th class="n">MC/TVL</th></tr></thead><tbody>' + comp + '</tbody></table></div></div>' +
      '<article class="card"><h2>Farm plan \u00b7 ' + r.farm_steps.length + ' steps \u00b7 ' + exact(r.plan.cost_usd) + ' cash \u00b7 ' + r.plan.hours.toFixed(1) + ' hours</h2><ol class="plan-list">' + steps + '</ol></article>';
  }

  /* ------------------------------------------------------------ model page */
  $('fit-line').innerHTML =
    'a = <b>' + fit.intercept + '</b>, b = <b>' + fit.slope + '</b>, fitted on <b>' + D.sample.length + '</b> live-token protocols with a usable market cap. The market median mcap/TVL is <b>' + fit.global_multiple.toFixed(3) + '\u00d7</b>; the size curve says a protocol with ten times the TVL trades at about ' + Math.pow(10, fit.slope).toFixed(2) + '\u00d7 the multiple.';
  $('spec-table').querySelector('tbody').innerHTML = ev.specs
    .map(
      (s) =>
        '<tr><td><b>' + esc(s.name) + '</b><div class="muted" style="font-size:10.5px">' + esc(s.detail) + '</div></td><td class="n">' + xf(s.leave_out_x) + '</td><td class="n">' + xf(s.walk_forward_x) + '</td><td class="n">' + (s.kept ? '<span class="kept">kept</span>' : '<span class="dropped">base</span>') + '</td></tr>',
    )
    .join('');
  $('spec-note').textContent = 'A miss is the median absolute error: \u00d72.89 means the typical held-out protocol would be off by a factor of 2.89. The flat multiple is the baseline; each fitted term must lower both columns to stay.';

  $('range-table').querySelector('tbody').innerHTML =
    '<tr><td>P25\u2013P75</td><td class="n">' + Math.round(ev.range.p25_p75_cover * 100) + '%</td></tr>' +
    '<tr><td>P10\u2013P90</td><td class="n">' + Math.round(ev.range.p10_p90_cover * 100) + '%</td></tr>' +
    '<tr><td>within \u00d73 of the fit</td><td class="n">' + Math.round(ev.range.within_x3 * 100) + '%</td></tr>';

  $('cohort-table').querySelector('tbody').innerHTML = od.cohorts
    .map((c) => '<tr><td>' + esc(c.label) + '</td><td class="n">' + c.n + '</td><td class="n">' + Math.round(c.share * 100) + '%</td></tr>')
    .join('');
  $('odds-note').textContent = 'The share of protocols in each age band whose record already carries a token. The curve is fitted to those shares, then read forward for the next ' + D.horizon_months + ' months.';

  $('lam').textContent = od.weibull_lambda;
  $('kay').textContent = od.weibull_k;
  $('odds-table').querySelector('tbody').innerHTML =
    '<tr><td>fitted curve</td><td class="n">' + od.brier.toFixed(4) + '</td></tr>' +
    '<tr><td>base rate (' + Math.round(od.base_rate * 100) + '%)</td><td class="n">' + od.base_brier.toFixed(4) + '</td></tr>' +
    '<tr><td>held-out protocols</td><td class="n">' + od.n + '</td></tr>';

  $('repro').innerHTML =
    '<span' + (fitOk ? '' : ' class="bad"') + '>fit refit on ' + refit.n + ' live rows, ' + refit.cats + ' categories, ' + dTxt + (fitOk ? ' = main.ts' : ' \u2260 main.ts') + '</span>' +
    '<span' + (reproduced === rows.length ? '' : ' class="bad"') + '>' + reproduced + ' / ' + rows.length + ' rows recomputed</span>' +
    '<span' + (hash === D.checksum ? '' : ' class="bad"') + '>checksum ' + hash + (hash === D.checksum ? ' = main.ts' : ' \u2260 main.ts') + '</span>' +
    '<span' + (sum === D.total_implied_usd ? '' : ' class="bad"') + '>total ' + money(sum) + (sum === D.total_implied_usd ? ' equal' : ' differs') + '</span>' +
    '<span' + (ranksOk && valuesOk ? '' : ' class="bad"') + '>ranks 1\u2013' + rows.length + ', values never rise</span>';
  $('hashbox').textContent =
    'refit a=' + refit.a.toFixed(4) + ' b=' + refit.b.toFixed(4) + ' \u00b7 ' + dTxt + ' against the program\u2019s fit\n' +
    'fit a=' + fit.intercept + ' b=' + fit.slope + ' \u00b7 \u03bb=' + od.weibull_lambda + ' k=' + od.weibull_k + '\n' +
    'board ' + rows.length + ' rows \u00b7 checksum ' + hash + ' \u00b7 total ' + exact(D.total_implied_usd);

  $('cat-table').querySelector('tbody').innerHTML = fit.categories
    .slice(0, 24)
    .map(
      (c) =>
        '<tr><td>' + esc(c.category) + '</td><td class="n">' + c.live_count + '</td><td class="n">' + c.median_ratio.toFixed(2) + '\u00d7</td><td class="n">' + (c.effect >= 0 ? '+' : '') + c.effect.toFixed(2) + '</td><td class="n">' + c.multiple_at_1b.toFixed(3) + '\u00d7</td></tr>',
    )
    .join('');

  /* ------------------------------------------------------------ chrome */
  const views = ['board', 'detail', 'model', 'live'];
  function show(view) {
    for (const v of views) $('view-' + v).hidden = v !== view;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-on', t.dataset.view === view));
  }
  document.querySelectorAll('.tab').forEach((t) =>
    t.addEventListener('click', () => {
      const v = t.dataset.view;
      location.hash = v === 'board' ? '#/' : v === 'live' ? '#/live' : '#/model';
    }),
  );
  $('snap-date').textContent = D.as_of;
  $('snap-src').textContent = sourceLabel(D.source);
  $('model-ver').textContent = D.model_version;
  $('foot-ver').textContent = D.model_version;
  $('foot-date').textContent = D.as_of;
  $('foot-count').textContent = rows.length;
  $('foot-src').textContent = sourceLabel(D.source);

  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    if (h.startsWith('p/')) {
      const slug = decodeURIComponent(h.slice(2));
      renderDetail(slug);
      show('detail');
      window.scrollTo(0, 0);
    } else if (h === 'model') show('model');
    else if (h === 'live') show('live');
    else show('board');
  }
  window.addEventListener('hashchange', route);
  renderBoard();
  route();
})();
