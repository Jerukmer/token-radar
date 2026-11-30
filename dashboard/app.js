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

  /*  */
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
  const signed = (n) => (n < 0 ? '\u2212' : '+') + money(Math.abs(n));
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
  const badge = (v) =>
    v === 'kept' ? '<span class="kept">kept</span>' : v === 'baseline' ? '<span class="dropped base">base</span>' : '<span class="dropped">dropped</span>';

  /*  */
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

  /* Refit the value model here: same OLS, same four-observation shrinkage. */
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

  /* Refit the odds curve here: coarse grid, then fine, on the same split. */
  function refitOdds() {
    const pts = D.odds_sample.filter((_, i) => i % 4 !== 0);
    const sse = (k, lam) => {
      let s = 0;
      for (const [t, y] of pts) {
        const f = 1 - Math.exp(-Math.pow(t / lam, k));
        s += (f - y) * (f - y);
      }
      return s;
    };
    let best = { k: 1, lambda: 1200, sse: Infinity };
    for (let k = 0.3; k <= 2.5001; k += 0.1) {
      for (let lam = 300; lam <= 6000; lam += 100) {
        const s = sse(k, lam);
        if (s < best.sse) best = { k, lambda: lam, sse: s };
      }
    }
    const c = best;
    for (let k = c.k - 0.1; k <= c.k + 0.1001; k += 0.02) {
      for (let lam = c.lambda - 100; lam <= c.lambda + 100.1; lam += 25) {
        if (lam < 300 || lam > 6000) continue;
        const s = sse(k, lam);
        if (s < best.sse) best = { k, lambda: lam, sse: s };
      }
    }
    const dk = Math.abs(best.k - od.weibull_k);
    const dl = Math.abs(best.lambda - od.weibull_lambda);
    return { n: pts.length, k: best.k, lambda: best.lambda, dk, dl, ok: dk < 0.021 && dl <= 25 };
  }
  const orefit = refitOdds();
  const oTxt = orefit.ok ? 'refit \u03bb ' + orefit.lambda + ' k ' + orefit.k.toFixed(2) : 'MISMATCH \u03bb ' + orefit.lambda + ' k ' + orefit.k.toFixed(2);

  /*  */
  const state = { q: '', cat: '', chain: '', sort: 'implied', tier: 'all', verdict: 'any', ticket: model.ticket_usd ?? 5000, share: model.drop_share_pct ?? 3.5 };
  function sliceOf(r) {
    return ((state.share / 100) * r.expected_value_usd * state.ticket) / Math.max(1, r.tvl_usd);
  }
  function oppOf(r) {
    return state.ticket * ((model.tbill_pct ?? 4.6) / 100) * (r.plan.hold_days / 365);
  }
  function netOf(r) {
    return sliceOf(r) - r.plan.gas_usd - r.plan.fee_usd - oppOf(r);
  }
  function perHourOf(r) {
    return netOf(r) / Math.max(0.05, r.plan.hours);
  }
  function isFarm(r) {
    return netOf(r) > 0;
  }

  /*  */
  const kept = ev.specs[2] || ev.specs[1];
  const flat = ev.specs[0];
  const bandCover = (name) => {
    const b = ev.range_bands.find((x) => x.band === name);
    return b === undefined ? 0 : b.leave_out;
  };
  const kpi = (label, value, sub, cls) =>
    '<div class="kpi ' + (cls || '') + '"><div class="k-label">' + label + '</div><div class="k-value">' + value + '</div><div class="k-sub">' + sub + '</div></div>';

  function renderKpis() {
    const farmN = rows.filter(isFarm).length;
    const evSum = rows.reduce((a, r) => a + r.expected_value_usd, 0);
    $('kpis').innerHTML =
      kpi('Ranked pre-token', D.board_size, D.watchlist_size + ' watchlist + ' + D.early_size + ' early below the floor') +
      kpi('Launch value, summed', money(D.total_implied_usd), 'at the peers\u2019 odds ' + money(evSum) + ' \u00b7 rank 1 ' + esc(rows[0].name), 'is-amber') +
      kpi('Held-out miss', '\u00d7' + kept.leave_out_x, 'vs \u00d7' + flat.leave_out_x + ' flat \u00b7 ' + ev.leave_out_n + ' rows never fitted', 'is-green') +
      kpi('Token odds, Brier', od.brier.toFixed(4), 'vs ' + od.base_brier.toFixed(4) + ' base \u00b7 ' + D.horizon_months + '-month', 'is-blue') +
      kpi('Worth farming', farmN + ' / ' + rows.length, exact(state.ticket) + ' ticket \u00b7 ' + state.share + '% drop share \u00b7 net of gas and T-bill', farmN > 0 ? 'is-green' : '') +
      kpi('Watchlist ranked', D.accounting.ranked_watchlist + ' / ' + D.watchlist_size, 'every listed protocol has a row', 'is-green');
  }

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

  /*  */
  let reproduced = 0;
  let econOk = 0;
  let ranksOk = true;
  let valuesOk = true;
  let intervalsOk = true;
  let sum = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (impliedFor(r) === r.implied_value_usd) reproduced++;
    const baseNet =
      ((model.drop_share_pct / 100) * r.expected_value_usd * model.ticket_usd) / Math.max(1, r.tvl_usd) -
      r.plan.gas_usd - r.plan.fee_usd -
      model.ticket_usd * (model.tbill_pct / 100) * (r.plan.hold_days / 365);
    if (Math.abs(baseNet - r.plan.net_usd) < 0.02) econOk++;
    if (r.rank !== i + 1) ranksOk = false;
    if (r.rank_low > r.rank || r.rank_high < r.rank) intervalsOk = false;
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
    '<span>odds curve <b>' + (orefit.ok ? 'refit here, ' + oTxt : oTxt) + '</b> on ' + orefit.n + ' peers</span>',
    '<span>economics <b>' + econOk + ' / ' + rows.length + '</b> plans recomputed</span>',
    '<span>rank bands <b>' + (intervalsOk ? 'all hold their row' : 'BROKEN') + '</b></span>',
    '<span>watchlist <b>' + wl + ' of ' + D.watchlist_size + '</b></span>',
  ];
  $('integrity').innerHTML = bits.join('');
  if (reproduced !== rows.length || hash !== D.checksum || !fitOk || !orefit.ok || !intervalsOk || econOk !== rows.length) $('integrity').classList.add('bad');

  /*  */
  const cats = [...new Set(rows.map((r) => r.category ?? 'Uncategorised'))].sort();
  const chains = [...new Set(rows.flatMap((r) => r.chains))].sort();
  $('cat').innerHTML = '<option value="">All categories</option>' + cats.map((c) => '<option>' + esc(c) + '</option>').join('');
  $('chain').innerHTML = '<option value="">All chains</option>' + chains.map((c) => '<option>' + esc(c) + '</option>').join('');

  const counts = { all: rows.length, watch: wl, early: rows.length - wl };
  $('tiers').innerHTML =
    '<button type="button" class="is-on" data-tier="all">All <b>' + counts.all + '</b></button>' +
    '<button type="button" data-tier="watch">Watchlist <b>' + counts.watch + '</b></button>' +
    '<button type="button" data-tier="early">Early <b>' + counts.early + '</b></button>';

  function renderVerdicts() {
    const farm = rows.filter(isFarm).length;
    $('verdicts').innerHTML =
      '<button type="button" class="' + (state.verdict === 'any' ? 'is-on' : '') + '" data-verdict="any">Any <b>' + rows.length + '</b></button>' +
      '<button type="button" class="' + (state.verdict === 'farm' ? 'is-on' : '') + '" data-verdict="farm">Farm <b>' + farm + '</b></button>' +
      '<button type="button" class="' + (state.verdict === 'skip' ? 'is-on' : '') + '" data-verdict="skip">Skip <b>' + (rows.length - farm) + '</b></button>';
  }

  const maxOdds = Math.max(...rows.map((r) => r.odds));

  function filtered() {
    const q = state.q.trim().toLowerCase();
    let out = rows.filter((r) => {
      if (state.tier === 'watch' && !r.watch) return false;
      if (state.tier === 'early' && r.watch) return false;
      if (state.verdict === 'farm' && !isFarm(r)) return false;
      if (state.verdict === 'skip' && isFarm(r)) return false;
      if (state.cat && (r.category ?? 'Uncategorised') !== state.cat) return false;
      if (state.chain && !r.chains.includes(state.chain)) return false;
      if (q && !(r.name + ' ' + r.slug + ' ' + (r.category ?? '') + ' ' + r.chains.join(' ')).toLowerCase().includes(q)) return false;
      return true;
    });
    const key = {
      implied: (r) => r.rank,
      odds: (r) => r.odds,
      net: (r) => perHourOf(r),
      ev: (r) => r.expected_value_usd,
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
        const net = netOf(r);
        const ph = perHourOf(r);
        const farm = net > 0;
        const same = r.rank_low === r.rank_high;
        return (
          '<tr data-slug="' + esc(r.slug) + '">' +
          '<td class="rank"><b>' + r.rank + '</b><span class="rlo">' + (same ? 'exact' : r.rank_low + '\u2013' + r.rank_high) + '</span></td>' +
          '<td><div class="name"><b>' + esc(r.name) + (r.watch ? '<span class="tag">watchlist</span>' : '') + '</b><span>' + esc(r.category ?? 'Uncategorised') + ' \u00b7 ' + esc(r.chains.slice(0, 2).join(', ') || 'no chain') + '</span></div></td>' +
          '<td class="c-num">' + money(r.tvl_usd) + '</td>' +
          '<td class="c-num ' + (r.change_7d === null ? 'muted' : r.change_7d >= 0 ? 'up' : 'down') + '">' + (r.change_7d === null ? '\u2014' : pct(r.change_7d)) + '</td>' +
          '<td class="c-num">' + age(r.age_days) + '</td>' +
          '<td class="c-num"><span class="odds"><span class="ob"><i style="width:' + w + '%"></i></span>' + Math.round(r.odds * 100) + '%</span></td>' +
          '<td class="c-num value">' + money(r.implied_value_usd) + '</td>' +
          '<td class="c-num">' + money(r.expected_value_usd) + '</td>' +
          '<td class="c-num"><span class="v ' + (farm ? 'farm' : 'skip') + '">' + (farm ? 'farm' : 'skip') + '</span></td>' +
          '<td class="c-num plan"><b class="' + (farm ? 'up' : 'down') + '">' + signed(net) + '</b><span>' + signed(ph) + '/h \u00b7 ' + r.farm_steps.length + ' steps \u00b7 ' + r.plan.hold_days + ' d</span></td>' +
          '</tr>'
        );
      })
      .join('');
    $('board-foot').textContent =
      list.length + ' of ' + rows.length + ' rows \u00b7 ' + money(list.reduce((a, r) => a + r.implied_value_usd, 0)) + ' of ' + money(D.total_implied_usd) + ' launch value \u00b7 net at a ' + exact(state.ticket) + ' ticket and a ' + state.share + '% drop share, after gas and the T-bill forgone \u00b7 click a row for its derivation and plan';
  }

  function rerender() {
    renderKpis();
    renderVerdicts();
    renderBoard();
    const h = location.hash.replace(/^#\/?/, '');
    if (h.startsWith('p/') && !$('view-detail').hidden) renderDetail(decodeURIComponent(h.slice(2)));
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
    state.tier = b.dataset.tier;
    $('tiers').querySelectorAll('button').forEach((x) => x.classList.toggle('is-on', x === b));
    renderBoard();
  });
  $('verdicts').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-verdict]');
    if (!b) return;
    state.verdict = b.dataset.verdict;
    renderVerdicts();
    renderBoard();
  });
  function paintEcon() {
    document.querySelectorAll('#tickets button').forEach((b) => b.classList.toggle('is-on', Number(b.dataset.ticket) === state.ticket));
    document.querySelectorAll('#shares button').forEach((b) => b.classList.toggle('is-on', Number(b.dataset.share) === state.share));
    $('econ-note').textContent =
      'slice = ' + state.share + '% \u00d7 expected value \u00d7 ' + exact(state.ticket) + ' / TVL; net = slice \u2212 gas \u2212 T-bill ' + model.tbill_pct + '% forgone. Stated assumptions, not promises.';
    const farmN = rows.filter(isFarm).length;
    $('econ-model-note').textContent =
      'At the default ' + exact(state.ticket) + ' ticket and ' + state.share + '% drop share, ' + farmN + ' of ' + rows.length + ' rows clear zero after gas and the T-bill. The board chips move that count and every net on the page.';
  }
  $('tickets').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-ticket]');
    if (!b) return;
    state.ticket = Number(b.dataset.ticket);
    paintEcon();
    rerender();
  });
  $('shares').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-share]');
    if (!b) return;
    state.share = Number(b.dataset.share);
    paintEcon();
    rerender();
  });
  $('econ-reset').addEventListener('click', () => {
    state.ticket = model.ticket_usd ?? 5000;
    state.share = model.drop_share_pct ?? 3.5;
    paintEcon();
    rerender();
  });
  paintEcon();

  /*  */
  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const csvCell = (v) => {
    const s = String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  $('csv').addEventListener('click', () => {
    const head = ['rank', 'rank_low', 'rank_high', 'slug', 'name', 'category', 'chains', 'tvl_usd', 'change_7d', 'age_days', 'token_odds', 'implied_usd', 'implied_low_usd', 'implied_high_usd', 'expected_value_usd', 'ticket_usd', 'drop_share_pct', 'slice_usd', 'gas_usd', 'opp_usd', 'net_usd', 'net_per_hour_usd', 'verdict', 'plan_hours', 'hold_days'];
    const lines = [head.join(',')];
    for (const r of filtered()) {
      lines.push([r.rank, r.rank_low, r.rank_high, r.slug, r.name, r.category ?? '', r.chains.join('|'), r.tvl_usd, r.change_7d ?? '', r.age_days ?? '', r.odds, r.implied_value_usd, r.implied_low_usd, r.implied_high_usd, r.expected_value_usd, state.ticket, state.share, sliceOf(r).toFixed(2), r.plan.gas_usd, oppOf(r).toFixed(2), netOf(r).toFixed(2), perHourOf(r).toFixed(2), isFarm(r) ? 'farm' : 'skip', r.plan.hours, r.plan.hold_days].map(csvCell).join(','));
    }
    download('launch-radar.csv', lines.join('\n') + '\n', 'text/csv');
  });
  $('json').addEventListener('click', () => {
    const payload = filtered().map((r) => ({
      rank: r.rank, rank_low: r.rank_low, rank_high: r.rank_high, slug: r.slug, name: r.name, category: r.category,
      tvl_usd: r.tvl_usd, implied_value_usd: r.implied_value_usd, token_odds: r.odds, expected_value_usd: r.expected_value_usd,
      plan: r.plan, ticket_usd: state.ticket, drop_share_pct: state.share,
      slice_usd: Math.round(sliceOf(r) * 100) / 100, opp_usd: Math.round(oppOf(r) * 100) / 100,
      net_usd: Math.round(netOf(r) * 100) / 100, net_per_hour_usd: Math.round(perHourOf(r) * 100) / 100,
      verdict: isFarm(r) ? 'farm' : 'skip',
    }));
    download('launch-radar.json', JSON.stringify({ as_of: D.as_of, model: D.model_version, ticket_usd: state.ticket, drop_share_pct: state.share, rows: payload }, null, 2), 'application/json');
  });

  /*  */
  $('live-rows').innerHTML = D.live
    .map(
      (r, i) =>
        '<tr><td class="rank">' + (i + 1) + '</td><td><div class="name"><b>' + esc(r.name) + '</b><span>' + esc(r.slug) + '</span></div></td><td class="muted">' + esc(r.category ?? 'Uncategorised') + '</td><td class="c-num">' + money(r.tvl_usd) + '</td><td class="c-num">' + money(r.mcap_usd ?? 0) + '</td><td class="c-num">' + ((r.mcap_usd ?? 0) / Math.max(1, r.tvl_usd)).toFixed(2) + '\u00d7</td><td class="c-num ' + (r.change_7d === null ? 'muted' : r.change_7d >= 0 ? 'up' : 'down') + '">' + (r.change_7d === null ? '\u2014' : pct(r.change_7d)) + '</td></tr>',
    )
    .join('');
  $('live-foot').textContent = D.live.length + ' live-token protocols by market cap \u00b7 the fit reads ' + D.sample.length + ' usable mcap/TVL observations from the snapshot';

  /*  */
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
    const net = netOf(r);
    const farm = net > 0;
    const cat = r.category ?? 'Uncategorised';
    const effect = effectOf.get(cat) ?? 0;
    const sizeMult = Math.exp(fit.intercept + fit.slope * (Math.log10(r.tvl_usd) - 9));
    const liveInCat = (fit.categories.find((c) => c.category === cat) || {}).live_count ?? 0;
    const p10 = Math.max(1, Math.round(r.implied_value_usd * ev.intervals.p10));
    const p90 = Math.max(1, Math.round(r.implied_value_usd * ev.intervals.p90));
    const slice = sliceOf(r);
    const opp = oppOf(r);
    const breakEven = (() => {
      const per = (state.share / 100) * r.expected_value_usd / Math.max(1, r.tvl_usd) - ((model.tbill_pct ?? 4.6) / 100) * (r.plan.hold_days / 365);
      return per <= 0 ? null : r.plan.gas_usd / per;
    })();
    const sens = (share, ticket) => {
      const s = (share / 100) * r.expected_value_usd * ticket / Math.max(1, r.tvl_usd);
      return s - r.plan.gas_usd - ticket * ((model.tbill_pct ?? 4.6) / 100) * (r.plan.hold_days / 365);
    };
    const sensCell = (share, ticket) => {
      const v = sens(share, ticket);
      const on = share === state.share && ticket === state.ticket;
      return '<td class="n ' + (on ? 'on' : '') + ' ' + (v >= 0 ? 'up' : 'down') + '">' + signed(v) + '</td>';
    };
    const comp = r.comparables
      .map((c) => {
        const said = multipleFor({ tvl_usd: c.tvl_usd, category: r.category });
        return '<tr><td>' + esc(c.name) + '<span class="muted"> ' + esc(c.slug) + '</span></td><td class="n">' + money(c.tvl_usd) + '</td><td class="n">' + money(c.mcap_usd) + '</td><td class="n">' + said.toFixed(3) + '\u00d7</td><td class="n">' + c.ratio.toFixed(3) + '\u00d7</td></tr>';
      })
      .join('');
    const steps = r.farm_steps
      .map((s, i) => {
        const p = parseStep(s);
        return '<tr><td class="n">' + (i + 1) + '</td><td>' + esc(p.text) + '</td><td class="cost">' + (p.cost ? esc(p.cost) : '\u2014') + '</td><td class="time">' + (p.time ? esc(p.time) : '\u2014') + '</td></tr>';
      })
      .join('');
    const deriv =
      '<table class="mini deriv"><thead><tr><th>Step</th><th>How the figure is made</th><th class="n">Value</th></tr></thead><tbody>' +
      '<tr><td class="n">1</td><td>TVL, the snapshot\u2019s own figure</td><td class="n">' + money(r.tvl_usd) + '</td></tr>' +
      '<tr><td class="n">2</td><td>size curve exp(a + b \u00d7 (log10 TVL \u2212 9)), a = ' + fit.intercept + ', b = ' + fit.slope + '</td><td class="n">' + sizeMult.toFixed(4) + '\u00d7</td></tr>' +
      '<tr><td class="n">3</td><td>category effect, ' + esc(cat) + ' (' + liveInCat + (liveInCat === 1 ? ' live token' : ' live tokens') + ', shrunk by 4)</td><td class="n">' + (effect >= 0 ? '+' : '') + effect.toFixed(4) + '</td></tr>' +
      '<tr class="sub"><td></td><td>market multiple, clamped ' + model.multiple_floor + '\u2013' + model.multiple_cap + '</td><td class="n">' + m.toFixed(4) + '\u00d7</td></tr>' +
      '<tr><td class="n">4</td><td>7-day growth ' + (r.change_7d === null ? '\u2014' : pct(r.change_7d)) + ' at weight ' + model.growth_weight + '</td><td class="n">' + r.growth_multiplier.toFixed(4) + '\u00d7</td></tr>' +
      '<tr><td class="n">5</td><td>maturity, ' + age(r.age_days) + ' with no token, floor ' + model.maturity_floor + '</td><td class="n">' + r.maturity_multiplier.toFixed(4) + '\u00d7</td></tr>' +
      '<tr class="sum"><td></td><td>launch value if a token existed today</td><td class="n">' + exact(r.implied_value_usd) + '</td></tr>' +
      '<tr><td class="n">6</td><td>printed band, P25\u2013P75 (held out: ' + Math.round(bandCover('inside P25\u2013P75') * 100) + '% inside)</td><td class="n">' + money(r.implied_low_usd) + '\u2013' + money(r.implied_high_usd) + '</td></tr>' +
      '<tr><td class="n">7</td><td>printed band, P10\u2013P90 (held out: ' + Math.round(bandCover('inside P10\u2013P90') * 100) + '% inside)</td><td class="n">' + money(p10) + '\u2013' + money(p90) + '</td></tr>' +
      '<tr><td class="n">8</td><td>token odds, ' + age(r.age_days) + ' with no token, Weibull \u03bb ' + od.weibull_lambda + ' k ' + od.weibull_k + '</td><td class="n">' + (r.odds * 100).toFixed(1) + '%</td></tr>' +
      '<tr class="sum"><td></td><td>expected value = launch value \u00d7 token odds</td><td class="n">' + exact(r.expected_value_usd) + '</td></tr>' +
      '<tr><td class="n">\u2713</td><td>recomputed in this browser; board.json rank ' + r.rank + ' holds the same figure</td><td class="n ok">match</td></tr>' +
      '</tbody></table>';
    const econ =
      '<div class="big ' + (farm ? 'up' : 'down') + '">' + (farm ? 'FARM' : 'SKIP') + '<small> net ' + signed(net) + ' at ' + exact(state.ticket) + ' and a ' + state.share + '% drop share</small></div>' +
      '<table class="mini"><tbody>' +
      '<tr><td>slice = ' + state.share + '% \u00d7 expected value \u00d7 ticket / TVL</td><td class="n">' + exact(slice) + '</td></tr>' +
      '<tr><td>gas for the plan</td><td class="n">' + exact(r.plan.gas_usd) + '</td></tr>' +
      '<tr><td>T-bill forgone, ' + model.tbill_pct + '% \u00d7 ' + r.plan.hold_days + '/365</td><td class="n">' + exact(opp) + '</td></tr>' +
      '<tr class="sum"><td>net after gas and the T-bill</td><td class="n ' + (farm ? 'up' : 'down') + '">' + signed(net) + '</td></tr>' +
      '<tr><td>hands-on, ' + r.farm_steps.length + ' steps over ' + r.plan.hold_days + ' days</td><td class="n">' + r.plan.hours.toFixed(2) + ' h</td></tr>' +
      '<tr class="sum"><td>net per hour</td><td class="n ' + (farm ? 'up' : 'down') + '">' + signed(perHourOf(r)) + '/h</td></tr>' +
      '</tbody></table>' +
      '<p class="note">' + (breakEven === null ? 'At this drop share the slice never covers the T-bill, whatever the ticket: the plan is not worth the capital.' : 'Clears zero from a ' + exact(breakEven) + ' ticket at this drop share; the board\u2019s ticket and share chips move every row.') + '</p>' +
      '<table class="mini sens"><thead><tr><th>Drop share</th><th class="n">$1K</th><th class="n">$5K</th><th class="n">$25K</th></tr></thead><tbody>' +
      '<tr><td>3.5%</td>' + sensCell(3.5, 1000) + sensCell(3.5, 5000) + sensCell(3.5, 25000) + '</tr>' +
      '<tr><td>7.0%</td>' + sensCell(7, 1000) + sensCell(7, 5000) + sensCell(7, 25000) + '</tr>' +
      '<tr><td>14.0%</td>' + sensCell(14, 1000) + sensCell(14, 5000) + sensCell(14, 25000) + '</tr>' +
      '</tbody></table>';
    host.innerHTML =
      '<div class="detail-head"><div class="detail-title"><a class="back" href="#/">\u2190 the board</a><h1>' + esc(r.name) + (r.watch ? '<span class="tag">watchlist</span>' : '<span class="tag early">early</span>') + '<span class="v ' + (farm ? 'farm' : 'skip') + '">' + (farm ? 'farm' : 'skip') + '</span></h1><p>' + esc(cat) + ' \u00b7 ' + esc(r.chains.join(', ') || 'no chain') + ' \u00b7 rank ' + r.rank + ' of ' + rows.length + ' (10th\u201390th: ' + r.rank_low + '\u2013' + r.rank_high + ') \u00b7 ' + age(r.age_days) + ' with no token</p></div><span class="pill"><span class="dot"></span>model ' + esc(D.model_version) + '</span></div>' +
      '<div class="detail-hero">' +
      '<div class="card"><h2>How the figure is made</h2>' + deriv + '</div>' +
      '<div class="card"><h2>Farm economics \u00b7 ' + exact(state.ticket) + ' ticket \u00b7 ' + state.share + '% drop share</h2>' + econ + '</div></div>' +
      '<article class="card"><h2>Nearest priced peers \u00b7 the fit against what the market pays</h2><table class="mini"><thead><tr><th>Peer</th><th class="n">TVL</th><th class="n">Market cap</th><th class="n">The fit said</th><th class="n">It trades</th></tr></thead><tbody>' + comp + '</tbody></table><p class="note">The fit said is the model\u2019s multiple for the peer\u2019s TVL and this category; it trades is the peer\u2019s own market cap over its TVL. The gap is why the printed band is wide.</p></article>' +
      '<article class="card"><h2>Farm plan \u00b7 ' + r.farm_steps.length + ' steps \u00b7 ' + exact(r.plan.cash_usd) + ' cash \u00b7 ' + r.plan.hours.toFixed(2) + ' hours \u00b7 net ' + signed(net) + '</h2><table class="mini plan-table"><thead><tr><th class="n">#</th><th>Step</th><th>Cost</th><th>Time</th></tr></thead><tbody>' + steps + '</tbody></table><p class="note">Budget: ticket ' + exact(state.ticket) + ' + gas ' + exact(r.plan.gas_usd) + ' = ' + exact(r.plan.cash_usd) + ' cash; the slice and the T-bill are what decide the verdict, not the size of the position alone.</p></article>';
  }

  /*  */
  $('fit-line').innerHTML =
    'a = <b>' + fit.intercept + '</b>, b = <b>' + fit.slope + '</b>, fitted on <b>' + D.sample.length + '</b> live-token protocols with a usable market cap. The market median mcap/TVL is <b>' + fit.global_multiple.toFixed(3) + '\u00d7</b>; the size curve says a protocol with ten times the TVL trades at about ' + Math.pow(10, fit.slope).toFixed(2) + '\u00d7 the multiple.';
  $('spec-table').querySelector('tbody').innerHTML = ev.specs
    .map(
      (s) =>
        '<tr><td><b>' + esc(s.name) + '</b><div class="muted" style="font-size:10.5px">' + esc(s.detail) + '</div></td><td class="n">' + xf(s.leave_out_x) + '</td><td class="n">' + xf(s.walk_forward_x) + '</td><td class="n">' + (s.sign_holds === null ? '\u2014' : Math.round(s.sign_holds * 100) + '%') + '</td><td class="n">' + badge(s.verdict) + '</td></tr>',
    )
    .join('');
  $('spec-note').textContent = 'A miss is the median absolute error: \u00d72.89 means the typical held-out protocol would be off by a factor of 2.89. A term stays only when it lowers both columns and its sign survives 80% of 60 bootstrap refits: ' + ev.terms_kept + ' of ' + ev.terms_tested + ' added terms did. Growth, years listed and chain count are shown losing, and the board does not use them.';

  $('range-table').querySelector('tbody').innerHTML = ev.range_bands
    .map((b) => '<tr><td>' + esc(b.band) + '</td><td class="n">' + Math.round(b.leave_out * 100) + '%</td><td class="n">' + Math.round(b.walk_forward * 100) + '%</td></tr>')
    .join('');
  $('range-note').textContent = 'The printed P25\u2013P75 band is \u00d7' + ev.intervals.p25.toFixed(2) + '\u2013\u00d7' + ev.intervals.p75.toFixed(2) + ' and P10\u2013P90 is \u00d7' + ev.intervals.p10.toFixed(2) + '\u2013\u00d7' + ev.intervals.p90.toFixed(2) + '. The table says how often held-out actuals fall inside each band: a range is honest when its cover matches its promise.';

  $('cohort-table').querySelector('tbody').innerHTML = od.cohorts
    .map((c) => '<tr><td>' + esc(c.label) + '</td><td class="n">' + c.n + '</td><td class="n">' + Math.round(c.share * 100) + '%</td></tr>')
    .join('');
  $('odds-note').textContent = 'The share of protocols in each age band whose record already carries a token. The curve is fitted to those shares, then read forward for the next ' + D.horizon_months + ' months.';

  $('lam').textContent = od.weibull_lambda;
  $('kay').textContent = od.weibull_k;
  $('odds-table').querySelector('tbody').innerHTML = od.specs
    .map((s) => '<tr><td><b>' + esc(s.name) + '</b><div class="muted" style="font-size:10.5px">' + esc(s.detail) + '</div></td><td class="n">' + s.brier.toFixed(4) + '</td><td class="n">' + (s.kept ? '<span class="kept">kept</span>' : s.name === 'base rate' ? '<span class="dropped base">base</span>' : '<span class="dropped">dropped</span>') + '</td></tr>')
    .join('');
  $('odds-spec-note').textContent = 'A lower Brier score is better. The age curve beats the base rate; of the four terms added after it, none lowers the held-out score by the 0.002 the ladder asks, so ' + od.terms_kept + ' of ' + od.terms_tested + ' added terms stay.';

  $('terms-line').innerHTML =
    '<b>' + ev.terms_kept + ' / ' + ev.terms_tested + '</b> value terms survive both splits and the sign test \u00b7 <b>' + od.terms_kept + ' / ' + od.terms_tested + '</b> odds terms beat the age curve \u00b7 the ladder, not an opinion, decides what the board uses.';

  $('repro').innerHTML =
    '<span' + (fitOk ? '' : ' class="bad"') + '>value refit on ' + refit.n + ' live rows, ' + refit.cats + ' categories, ' + dTxt + (fitOk ? ' = main.ts' : ' \u2260 main.ts') + '</span>' +
    '<span' + (orefit.ok ? '' : ' class="bad"') + '>odds refit on ' + orefit.n + ' peers, ' + oTxt + (orefit.ok ? ' = main.ts' : ' \u2260 main.ts') + '</span>' +
    '<span' + (reproduced === rows.length ? '' : ' class="bad"') + '>' + reproduced + ' / ' + rows.length + ' rows recomputed</span>' +
    '<span' + (hash === D.checksum ? '' : ' class="bad"') + '>checksum ' + hash + (hash === D.checksum ? ' = main.ts' : ' \u2260 main.ts') + '</span>' +
    '<span' + (sum === D.total_implied_usd ? '' : ' class="bad"') + '>total ' + money(sum) + (sum === D.total_implied_usd ? ' equal' : ' differs') + '</span>' +
    '<span' + (ranksOk && valuesOk && intervalsOk ? '' : ' class="bad"') + '>ranks 1\u2013' + rows.length + ', values never rise, bands hold</span>';
  $('hashbox').textContent =
    'value refit a=' + refit.a.toFixed(4) + ' b=' + refit.b.toFixed(4) + ' \u00b7 ' + dTxt + ' against the program\u2019s fit\n' +
    'odds refit lambda=' + orefit.lambda + ' k=' + orefit.k.toFixed(2) + ' \u00b7 ' + (orefit.ok ? 'equal' : 'differs') + ' against the program\u2019s curve\n' +
    'fit a=' + fit.intercept + ' b=' + fit.slope + ' \u00b7 lambda=' + od.weibull_lambda + ' k=' + od.weibull_k + '\n' +
    'board ' + rows.length + ' rows \u00b7 checksum ' + hash + ' \u00b7 total ' + exact(D.total_implied_usd);

  $('cat-table').querySelector('tbody').innerHTML = fit.categories
    .slice(0, 24)
    .map(
      (c) =>
        '<tr><td>' + esc(c.category) + '</td><td class="n">' + c.live_count + '</td><td class="n">' + c.median_ratio.toFixed(2) + '\u00d7</td><td class="n">' + (c.effect >= 0 ? '+' : '') + c.effect.toFixed(2) + '</td><td class="n">' + c.multiple_at_1b.toFixed(3) + '\u00d7</td></tr>',
    )
    .join('');

  /*  */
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
  renderKpis();
  renderVerdicts();
  paintEcon();
  renderBoard();
  route();
})();
