// The Stationery Ledger: renders data/results.json (embedded at build time) into five views.
'use strict';

(function () {
  const R = JSON.parse(document.getElementById('data').textContent);
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const TYPES = Object.keys(R.types).sort();
  const ASPECT_TYPES = Object.keys(R.aspects).sort();
  const SMOOTH = 'Smooth writing';   // a praise theme, left out of complaint charts
  const PAGE_SIZE = 50;

  // ---------- formatting ----------
  const nf = new Intl.NumberFormat('en-US');
  const fmt = (n) => nf.format(n);
  const usd = (n) => '$' + Number(n).toFixed(2);
  const signed = (n, d = 2) => (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n).toFixed(d);
  const pText = (p) => (p < 0.001 ? 'p < 0.001' : 'p = ' + p.toFixed(3));
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const listText = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  const median = (xs) => { const a = [...xs].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
  const options = (values, allLabel, allValue = '') =>
    (allLabel ? `<option value="${esc(allValue)}">${esc(allLabel)}</option>` : '') +
    values.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
  const ASIN_RE = /^[A-Z0-9]{10}$/;
  const productLink = (title, asin) => ASIN_RE.test(asin)
    ? `<a href="https://www.amazon.com/dp/${asin}" target="_blank" rel="noopener noreferrer">${esc(title)}</a>`
    : esc(title);

  // ---------- storage (can throw in private modes / sandboxed frames) ----------
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* not persisted */ } },
  };

  // ---------- theme ----------
  const themeBtn = $('theme');
  const darkQuery = matchMedia('(prefers-color-scheme: dark)');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function syncThemeButton() {
    themeBtn.setAttribute('aria-checked', String(root.dataset.theme === 'dark'));
  }
  function setTheme(theme, persist) {
    root.dataset.theme = theme;
    if (persist) store.set('ledger-theme', theme);
    syncThemeButton();
    refreshChartTheme();
    renderCurrent();
  }
  themeBtn.addEventListener('click', () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark', true));
  darkQuery.addEventListener('change', (e) => { if (!store.get('ledger-theme')) setTheme(e.matches ? 'dark' : 'light', false); });

  // ---------- charts ----------
  const chartsOK = typeof window.Chart === 'function';
  const charts = {};
  let C = {};

  function refreshChartTheme() {
    const s = getComputedStyle(root), v = (n) => s.getPropertyValue(n).trim();
    C = { ink: v('--ink'), ink2: v('--ink-2'), ink3: v('--ink-3'), rule: v('--rule'), red: v('--red'),
          blue: v('--blue'), blueSoft: v('--blue-soft'), paper: v('--paper') };
    if (!chartsOK) return;
    const d = Chart.defaults;
    d.color = C.ink3;
    d.borderColor = C.rule;
    d.font.family = getComputedStyle(document.body).fontFamily;
    d.font.size = 12;
    d.animation = reduceMotion.matches ? false : { duration: 300 };
    d.plugins.legend.display = false;
    d.plugins.legend.labels.boxWidth = 10;
    d.plugins.legend.labels.boxHeight = 10;
    Object.assign(d.plugins.tooltip, {
      backgroundColor: C.ink, titleColor: C.paper, bodyColor: C.paper,
      cornerRadius: 2, displayColors: false, padding: 8,
    });
  }
  reduceMotion.addEventListener('change', () => { refreshChartTheme(); renderCurrent(); });

  function draw(id, cfg, emptyMessage) {
    const canvas = $(id), box = canvas.parentElement;
    if (charts[id]) { charts[id].destroy(); delete charts[id]; }
    box.querySelector('.note')?.remove();
    canvas.hidden = false;
    const msg = chartsOK ? emptyMessage : 'The chart library did not load, so this chart cannot be drawn. Try reloading the page.';
    if (msg) {
      canvas.hidden = true;
      const note = document.createElement('p');
      note.className = 'note';
      note.textContent = msg;
      box.append(note);
      return;
    }
    cfg.options = { responsive: true, maintainAspectRatio: false, ...cfg.options };
    charts[id] = new Chart(canvas, cfg);
  }

  const axisTitle = (text) => ({ display: !!text, text, color: C.ink3 });
  function hbar(labels, data, colors, xTitle, { x = {}, tip } = {}) {
    return {
      type: 'bar',
      data: { labels, datasets: [{ data, backgroundColor: colors, barPercentage: 0.75, categoryPercentage: 0.9 }] },
      options: {
        indexAxis: 'y',
        plugins: { tooltip: tip ? { callbacks: { label: tip } } : {} },
        scales: { x: { title: axisTitle(xTitle), grid: { color: C.rule }, border: { display: false }, ...x },
                  y: { grid: { display: false }, border: { color: C.ink3 }, ticks: { color: C.ink2, autoSkip: false } } },
      },
    };
  }

  // ---------- shared derived numbers ----------
  function weightedAspects(kind) {
    const out = {}; let total = 0;
    Object.values(R.aspects).forEach((a) => {
      const w = kind === 'neg' ? a.neg_n : a.n;
      total += w;
      Object.entries(a[kind]).forEach(([k, v]) => { out[k] = (out[k] || 0) + v * w; });
    });
    Object.keys(out).forEach((k) => { out[k] /= total; });
    return out;
  }
  const complaints = (t) => {
    const src = !t || t === 'All' ? weightedAspects('neg') : R.aspects[t]?.neg;
    if (!src) return [];
    return Object.entries(src).filter(([k]) => k !== SMOOTH).sort((a, b) => b[1] - a[1]);
  };
  const overallComplaints = complaints('All');
  const discounts = Object.entries(R.pack_discount_per_doubling).sort((a, b) => a[1] - b[1]);
  const typicalDiscount = median(discounts.map((d) => d[1]));
  const priceByType = Object.entries(R.price_rating_by_type).sort((a, b) => b[1] - a[1]);
  const peakMonth = (series) => MONTHS[series.indexOf(Math.max(...series))];
  const topMonths = (series, n) => series.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, n)
    .sort((a, b) => a[1] - b[1]).map(([, i]) => MONTHS[i]);
  const ratingBuckets = (() => {
    const out = {};
    Object.entries(R.rating_dist).forEach(([k, v]) => { const r = Math.round(+k); out[r] = (out[r] || 0) + v; });
    return Object.entries(out).sort((a, b) => a[0] - b[0]);
  })();

  // ---------- overview ----------
  const cat = $('cat');
  cat.innerHTML = options(TYPES, 'All types');
  cat.addEventListener('change', renderOverview);

  function renderOverview() {
    const c = cat.value, T = c ? R.types[c] : null;
    const totalRatings = c ? T.ratings : Object.values(R.types).reduce((s, t) => s + t.ratings, 0);
    const kpis = [
      [fmt(c ? T.n : R.n_products), 'listings'],
      [usd(c ? T.median_price : R.median_price), 'median price'],
      [(c ? T.mean_rating : R.mean_rating).toFixed(2), 'average rating'],
      [(totalRatings / 1e6).toFixed(2) + 'M', 'ratings in total'],
      c ? [usd(T.median_unit), 'median price per item'] : [fmt(R.n_brands), 'brands'],
    ];
    $('kpis').innerHTML = kpis.map(([v, l]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join('');

    const mark = (name) => (name === c ? C.red : C.blue);

    const prices = TYPES.map((k) => [k, R.types[k].median_price]).sort((a, b) => b[1] - a[1]);
    draw('c1', hbar(prices.map((x) => x[0]), prices.map((x) => x[1]), prices.map((x) => mark(x[0])), 'Median price (USD)',
      { tip: (t) => usd(t.raw) }));

    const pts = R.sample.filter((r) => !c || r[0] === c).map((r) => ({ x: r[2], y: r[3], b: r[1] }));
    draw('c2', {
      type: 'scatter',
      data: { datasets: [{ data: pts, backgroundColor: C.blue + '55', pointRadius: 2.5, pointHoverRadius: 4 }] },
      options: {
        plugins: { tooltip: { callbacks: { label: (t) => `${t.raw.b}: ${usd(t.raw.x)}, ${t.raw.y} stars` } } },
        scales: {
          x: { type: 'logarithmic', title: axisTitle('Price (USD, log scale)'), grid: { color: C.rule }, border: { display: false } },
          y: { min: 2.5, max: 5, title: axisTitle('Average rating'), grid: { color: C.rule }, border: { display: false } },
        },
      },
    }, pts.length ? null : 'No sampled listings for this type.');

    const season = R.seasonality[c || 'All'];
    draw('c3', season && {
      type: 'line',
      data: { labels: MONTHS, datasets: [{ data: season, borderColor: C.red, backgroundColor: C.red, borderWidth: 2, pointRadius: 2.5, tension: 0.25 }] },
      options: { scales: { x: { grid: { display: false } }, y: { suggestedMin: 0.7, suggestedMax: 1.3, grid: { color: C.rule }, border: { display: false } } } },
    }, season ? null : `Too few ${c} reviews in the sample to show a monthly pattern.`);

    const agg = {};
    R.brand_rows.filter((r) => !c || r[0] === c).forEach(([, brand, n, rating, , ratings]) => {
      const a = agg[brand] || (agg[brand] = { n: 0, w: 0, k: 0 });
      a.n += n; a.w += rating * ratings; a.k += ratings;
    });
    const brands = Object.entries(agg).filter(([, a]) => a.n >= (c ? 3 : 8))
      .map(([k, a]) => [`${k} (${a.n})`, a.w / a.k]).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const lo = brands.length ? Math.floor(Math.min(...brands.map((b) => b[1])) * 10) / 10 - 0.1 : 4;
    draw('c4', hbar(brands.map((x) => x[0]), brands.map((x) => x[1]), C.blue, 'Weighted average rating',
      { x: { min: Math.max(1, lo), max: 5 }, tip: (t) => t.raw.toFixed(2) + ' stars' }),
      brands.length ? null : 'No brand has at least three listings of this type.');

    const comp = complaints(c);
    draw('c5', hbar(comp.map((x) => x[0]), comp.map((x) => x[1]), C.red, '% of 1–2 star reviews',
      { tip: (t) => t.raw.toFixed(1) + '%' }),
      comp.length ? null : `Too few ${c} reviews in the sample to break down complaints.`);

    draw('c6', hbar(discounts.map((x) => x[0]), discounts.map((x) => x[1]), discounts.map((x) => mark(x[0])), '% change in price per item',
      { tip: (t) => signed(t.raw, 1) + '% per item' }),
      discounts.length ? null : 'Not enough multipack listings.');
  }

  // ---------- findings ----------
  let seasonPicked = ['All', 'Notebook'].filter((k) => R.seasonality[k]);
  let findingType = 'All';
  const nb = R.seasonality.Notebook;

  const FINDINGS = [
    {
      title: 'Ratings pile up at 4 and 5 stars', level: 3,
      big: R.mean_rating.toFixed(2), label: 'average star rating across all listings',
      take: `${Math.round(R.share_4plus * 100)}% of listings average 4.0 stars or more.`,
      why: 'Stars alone barely separate good from great. Look at how many people rated a product and what they wrote.',
      draw: () => draw('f1', {
        type: 'bar',
        data: { labels: ratingBuckets.map(([k]) => k + ' stars'),
                datasets: [{ data: ratingBuckets.map(([, v]) => v), backgroundColor: ratingBuckets.map(([k]) => (k >= 4 ? C.blue : C.blueSoft)), barPercentage: 0.6 }] },
        options: { plugins: { tooltip: { callbacks: { label: (t) => fmt(t.raw) + ' listings' } } },
                   scales: { y: { title: axisTitle('Listings (rounded rating)'), grid: { color: C.rule }, border: { display: false } }, x: { grid: { display: false } } } },
      }),
    },
    {
      title: 'Price barely predicts rating', level: 2,
      big: R.price_rating.rho.toFixed(2), label: 'Spearman correlation of price with rating (0 = no link, 1 = perfect)',
      take: 'Paying more does not reliably buy a better-rated product.',
      why: `The link is strongest for ${listText(priceByType.slice(0, 3).map((x) => lower(x[0])))}, and close to zero for ${listText(priceByType.slice(-2).map((x) => lower(x[0])))}.`,
      draw: () => draw('f1', hbar(priceByType.map((x) => x[0]), priceByType.map((x) => x[1]),
        priceByType.map((x) => (x[1] >= 0.15 ? C.blue : C.blueSoft)), 'Correlation of price with rating',
        { tip: (t) => 'rho = ' + t.raw.toFixed(2) })),
    },
    {
      title: 'Bulk packs are much cheaper per item', level: 2,
      big: signed(Math.round(typicalDiscount), 0) + '%', label: 'typical change in price per item when the pack size doubles',
      take: `Across ${discounts.length} product types, doubling the pack cuts the price per item by ${Math.round(-discounts[discounts.length - 1][1])}–${Math.round(-discounts[0][1])}%.`,
      why: 'Pack sizes are parsed from titles, so read the exact figures loosely. The direction holds in every type.',
      draw: () => draw('f1', hbar(discounts.map((x) => x[0]), discounts.map((x) => x[1]), C.blue, '% change in price per item',
        { tip: (t) => signed(t.raw, 1) + '%' })),
    },
    {
      title: 'Japanese brands rate slightly higher', level: 1,
      big: signed(R.japan.diff) , label: `stars above other brands of the same product type (${fmt(R.japan.n_jp)} listings, ${pText(R.japan.p)})`,
      take: 'Most large Japanese makers sit a little above the average for their product type.',
      why: 'A tenth of a star is small, and it can come from which products each brand sells. It does not show better quality.',
      draw: () => {
        const b = R.japan.by_brand || [];
        draw('f1', hbar(b.map(([n, k]) => `${n} (${fmt(k)})`), b.map((x) => x[2]), b.map((x) => (x[2] >= 0 ? C.blue : C.red)),
          'Stars vs non-Japanese brands, same type', { tip: (t) => signed(t.raw, 3) + ' stars' }),
          b.length ? null : 'No per-brand breakdown in this build.');
      },
    },
    {
      title: 'Unhappy buyers complain about build and feel', level: 2,
      big: Math.round(overallComplaints[0][1]) + '%', label: `of 1–2 star reviews mention: ${lower(overallComplaints[0][0])}`,
      take: `The next most common complaints are ${listText(overallComplaints.slice(1, 3).map((x) => lower(x[0])))}.`,
      why: 'Search a product’s reviews for these themes before buying. Pick a type to see how the mix changes.',
      ctl: () => `<label for="fa">Product type</label><select id="fa">${options(ASPECT_TYPES, 'All types', 'All')}</select>`,
      bind: () => {
        const s = $('fa'); s.value = findingType;
        s.addEventListener('change', () => { findingType = s.value; FINDINGS[4].draw(); });
      },
      draw: () => {
        const e = complaints(findingType);
        draw('f1', hbar(e.map((x) => x[0]), e.map((x) => x[1]), C.red, '% of 1–2 star reviews', { tip: (t) => t.raw.toFixed(1) + '%' }));
      },
    },
    {
      title: 'Reviews peak around the holidays', level: 1,
      big: peakMonth(R.seasonality.All), label: 'busiest month for reviews, 2013–2022',
      take: nb ? `Notebook reviews run highest in ${listText(topMonths(nb, 3))}: the holidays and back to school.` : 'Review volume rises at the turn of the year.',
      why: 'Reviews lag purchases and the sample is not random, so this hints at buying seasons without proving them.',
      ctl: () => `<span class="visually-hidden">Series shown:</span>` + Object.keys(R.seasonality).map((k) =>
        `<button type="button" class="toggle" data-k="${esc(k)}" aria-pressed="${seasonPicked.includes(k)}">${esc(k)}</button>`).join(''),
      bind: () => {
        document.querySelectorAll('#fp .toggle').forEach((b) => b.addEventListener('click', () => {
          const k = b.dataset.k, on = seasonPicked.includes(k);
          if (on && seasonPicked.length === 1) return;          // keep at least one line on the chart
          seasonPicked = on ? seasonPicked.filter((x) => x !== k) : [...seasonPicked, k];
          b.setAttribute('aria-pressed', String(!on));
          FINDINGS[5].draw();
        }));
      },
      draw: () => {
        const cols = [C.red, C.blue, C.ink2, C.blueSoft, C.ink3];
        draw('f1', {
          type: 'line',
          data: { labels: MONTHS, datasets: seasonPicked.map((k, i) => ({ label: k, data: R.seasonality[k], borderColor: cols[i % cols.length],
            backgroundColor: cols[i % cols.length], borderWidth: 2, pointRadius: 2, tension: 0.25, borderDash: i >= cols.length ? [4, 3] : [] })) },
          options: { plugins: { legend: { display: seasonPicked.length > 1, position: 'bottom', align: 'start' } },
                     scales: { y: { suggestedMin: 0.7, suggestedMax: 1.3, title: axisTitle('Reviews vs an average month (1.0)'), grid: { color: C.rule }, border: { display: false } },
                               x: { grid: { display: false } } } },
        });
      },
    },
  ];
  const LEVELS = ['', 'Weak', 'Moderate', 'Strong'];

  let currentFinding = 0;
  const list = $('fb'), panel = $('fp');
  list.innerHTML = FINDINGS.map((f, i) =>
    `<button type="button" role="tab" id="ft-${i}" aria-controls="fp" aria-selected="false" tabindex="-1"><span>${i + 1}</span><span>${esc(f.title)}</span></button>`).join('');
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  tabs.forEach((t, i) => t.addEventListener('click', () => showFinding(i)));
  list.addEventListener('keydown', (e) => {
    const map = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    let next = null;
    if (e.key in map) next = (currentFinding + map[e.key] + tabs.length) % tabs.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = tabs.length - 1;
    if (next === null) return;
    e.preventDefault();
    showFinding(next);
    tabs[next].focus();
  });

  function showFinding(i) {
    currentFinding = i;
    const f = FINDINGS[i];
    tabs.forEach((t, j) => { t.setAttribute('aria-selected', String(j === i)); t.tabIndex = j === i ? 0 : -1; });
    panel.setAttribute('aria-labelledby', 'ft-' + i);
    const meter = [1, 2, 3].map((n) => `<i class="${n <= f.level ? 'on' : ''}"></i>`).join('');
    panel.innerHTML = `
      <span class="evidence"><span class="meter" aria-hidden="true">${meter}</span>${LEVELS[f.level]} evidence</span>
      <div class="big">${esc(f.big)}</div>
      <div class="big-label">${esc(f.label)}</div>
      <p class="take">${esc(f.take)}</p>
      ${f.ctl ? `<div class="ctl">${f.ctl()}</div>` : ''}
      <div class="cv"><canvas id="f1" role="img" aria-label="${esc(f.title)} chart"></canvas></div>
      <p class="so-what"><b>So what:</b> ${esc(f.why)}</p>`;
    f.bind?.();
    f.draw();
  }

  // ---------- reviews ----------
  const rsel = $('rsel');
  rsel.innerHTML = options(ASPECT_TYPES, 'All types', 'All');
  rsel.addEventListener('change', renderReviews);
  $('terms').innerHTML =
    `<div><h4 class="neg">Complaints</h4><ol>${R.text_model.complaint_terms.map((w) => `<li>${esc(w)}</li>`).join('')}</ol></div>` +
    `<div><h4 class="pos">Praise</h4><ol>${R.text_model.praise_terms.map((w) => `<li>${esc(w)}</li>`).join('')}</ol></div>`;

  function renderReviews() {
    const t = rsel.value;
    const neg = t === 'All' ? weightedAspects('neg') : R.aspects[t].neg;
    const pos = t === 'All' ? weightedAspects('pos') : R.aspects[t].pos;
    const keys = Object.keys(neg).sort((a, b) => neg[b] - neg[a]);
    draw('r1', {
      type: 'bar',
      data: { labels: keys, datasets: [
        { label: '1–2 star reviews', data: keys.map((k) => neg[k]), backgroundColor: C.red, barPercentage: 0.8, categoryPercentage: 0.7 },
        { label: '4–5 star reviews', data: keys.map((k) => pos[k]), backgroundColor: C.blue, barPercentage: 0.8, categoryPercentage: 0.7 }] },
      options: {
        plugins: { legend: { display: true, position: 'bottom', align: 'start' },
                   tooltip: { callbacks: { label: (x) => `${x.dataset.label}: ${x.raw.toFixed(1)}%` } } },
        scales: { y: { title: axisTitle('% of reviews mentioning it'), grid: { color: C.rule }, border: { display: false } },
                  x: { grid: { display: false }, ticks: { color: C.ink2 } } },
      },
    });
    const years = Object.entries(R.review_years).sort((a, b) => a[0] - b[0]);
    draw('r2', {
      type: 'bar',
      data: { labels: years.map((y) => y[0]), datasets: [{ data: years.map((y) => y[1]), backgroundColor: C.blue }] },
      options: { plugins: { tooltip: { callbacks: { label: (x) => fmt(x.raw) + ' reviews' } } },
                 scales: { y: { grid: { color: C.rule }, border: { display: false } }, x: { grid: { display: false } } } },
    });
  }

  // ---------- explorer ----------
  // sample rows: [type, brand, price, rating, n ratings, title, asin]
  const COLS = [
    { key: 5, label: 'Product', kind: 'text', cls: 'title' },
    { key: 1, label: 'Brand', kind: 'text' },
    { key: 0, label: 'Type', kind: 'text', cls: 'muted' },
    { key: 2, label: 'Price', kind: 'num', show: usd },
    { key: 3, label: 'Rating', kind: 'num', show: (v) => v.toFixed(1) },
    { key: 4, label: 'Ratings', kind: 'num', show: fmt },
  ];
  const ex = { q: '', type: '', minRating: 0, maxPrice: null, sortKey: 4, sortDir: -1, limit: PAGE_SIZE };
  const xq = $('xq'), xt = $('xt'), xr = $('xr'), xp = $('xp'), xform = $('xf'), xreset = $('xreset'), xmore = $('xmore');
  xt.innerHTML = options(TYPES, 'All types');

  let searchTimer;
  xq.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { ex.q = xq.value.trim().toLowerCase(); ex.limit = PAGE_SIZE; renderExplorer(); }, 150);
  });
  xt.addEventListener('change', () => { ex.type = xt.value; ex.limit = PAGE_SIZE; renderExplorer(); });
  xr.addEventListener('change', () => { ex.minRating = +xr.value; ex.limit = PAGE_SIZE; renderExplorer(); });
  xp.addEventListener('input', () => {
    const raw = xp.value.trim(), n = Number(raw);
    const invalid = raw !== '' && !(n > 0);
    xp.setAttribute('aria-invalid', String(invalid));
    $('xp-err').hidden = !invalid;
    ex.maxPrice = raw === '' || invalid ? null : n;
    ex.limit = PAGE_SIZE;
    renderExplorer();
  });
  xform.addEventListener('submit', (e) => e.preventDefault());
  xform.addEventListener('reset', () => {
    // The browser clears the fields after this event, so read state on the next tick.
    setTimeout(() => {
      Object.assign(ex, { q: '', type: '', minRating: 0, maxPrice: null, limit: PAGE_SIZE });
      xp.setAttribute('aria-invalid', 'false');
      $('xp-err').hidden = true;
      renderExplorer();
      xq.focus();
    });
  });
  xmore.addEventListener('click', () => { ex.limit += PAGE_SIZE; renderExplorer(); });

  function sortRows(rows) {
    const col = COLS.find((c) => c.key === ex.sortKey);
    const cmp = col.kind === 'num' ? (a, b) => a[ex.sortKey] - b[ex.sortKey]
                                   : (a, b) => String(a[ex.sortKey]).localeCompare(String(b[ex.sortKey]), 'en', { sensitivity: 'base' });
    return rows.sort((a, b) => cmp(a, b) * ex.sortDir);
  }

  function renderExplorer() {
    const filtered = R.sample.filter((r) =>
      (!ex.type || r[0] === ex.type) && r[3] >= ex.minRating && (ex.maxPrice === null || r[2] <= ex.maxPrice) &&
      (!ex.q || (r[5] + ' ' + r[1]).toLowerCase().includes(ex.q)));
    const rows = sortRows(filtered);
    const shown = rows.slice(0, ex.limit);
    const isDefault = !ex.q && !ex.type && !ex.minRating && ex.maxPrice === null && !xp.value;
    xreset.disabled = isDefault;

    $('xc').innerHTML = `<b>${fmt(rows.length)}</b> of ${fmt(R.sample.length)} sampled listings` +
      (rows.length > shown.length ? ` &middot; showing ${fmt(shown.length)}` : '');

    const head = '<thead><tr>' + COLS.map((c) => {
      const active = c.key === ex.sortKey;
      const aria = active ? ` aria-sort="${ex.sortDir > 0 ? 'ascending' : 'descending'}"` : '';
      const arrow = active ? (ex.sortDir > 0 ? '\u2191' : '\u2193') : '';
      return `<th scope="col" class="${c.kind === 'num' ? 'num' : ''}"${aria}><button type="button" data-k="${c.key}">${c.label}<span class="arrow" aria-hidden="true">${arrow}</span></button></th>`;
    }).join('') + '</tr></thead>';

    const body = shown.length
      ? shown.map((r) => '<tr>' + COLS.map((c) => {
          const v = r[c.key];
          const cell = c.key === 5 ? productLink(v, r[6]) : esc(c.show ? c.show(v) : v);
          return `<td class="${c.kind === 'num' ? 'num' : c.cls || ''}">${cell}</td>`;
        }).join('') + '</tr>').join('')
      : `<tr class="empty"><td colspan="${COLS.length}">No listings match these filters.</td></tr>`;

    const table = $('xtab');
    table.innerHTML = head + '<tbody>' + body + '</tbody>';
    table.querySelectorAll('th button').forEach((b) => b.addEventListener('click', () => {
      const k = +b.dataset.k, col = COLS.find((c) => c.key === k);
      ex.sortDir = ex.sortKey === k ? -ex.sortDir : (col.kind === 'num' ? -1 : 1);
      ex.sortKey = k;
      renderExplorer();
      $('xtab').querySelector(`th button[data-k="${k}"]`).focus();
    }));

    const left = rows.length - shown.length;
    xmore.hidden = left <= 0;
    xmore.textContent = `Show ${fmt(Math.min(PAGE_SIZE, left))} more`;

    // gems: [type, title, brand, price, rating, n ratings, asin]
    const gems = R.gems.filter((r) => !ex.type || r[0] === ex.type);
    $('gems').innerHTML = gems.length
      ? '<thead><tr><th scope="col">Product</th><th scope="col">Brand</th><th scope="col">Type</th><th scope="col" class="num">Price</th><th scope="col" class="num">Rating</th><th scope="col" class="num">Ratings</th></tr></thead><tbody>' +
        gems.map((r) => `<tr><td class="title">${productLink(r[1], r[6])}</td><td>${esc(r[2])}</td><td class="muted">${esc(r[0])}</td><td class="num">${usd(r[3])}</td><td class="num">${r[4].toFixed(1)}</td><td class="num">${fmt(r[5])}</td></tr>`).join('') + '</tbody>'
      : `<tbody><tr class="empty"><td>No hidden gems for ${esc(ex.type)}: the type has too few listings, or none pass the filter.</td></tr></tbody>`;
  }

  // ---------- methods ----------
  function renderMethods() {
    const m = R.model, tm = R.text_model;
    $('mg').innerHTML = `
      <section class="panel"><h3>Data</h3>
        <p>Amazon Reviews 2023 (McAuley Lab, UC San Diego): item metadata from Office Products and Arts, Crafts &amp; Sewing, plus the first 60,000 matching Office Products reviews.</p>
        <p class="facts">${fmt(R.n_products)} listings &middot; ${fmt(R.n_brands)} brands &middot; ${fmt(R.n_reviews)} reviews</p></section>
      <section class="panel"><h3>Pipeline</h3><ol class="steps">
        <li>Filter the raw files to stationery by keyword, price and rating count</li>
        <li>Drop duplicates and accessories, normalise brand names</li>
        <li>Assign ${TYPES.length} product types from titles and parse pack sizes</li>
        <li>Run the statistics, text mining and prediction model</li>
        <li>Export one JSON file, embedded in this page at build time</li></ol></section>
      <section class="panel span"><h3>Methods and results</h3><div class="table-scroll"><table class="ledger">
        <thead><tr><th scope="col">Method</th><th scope="col">Used for</th><th scope="col">Result</th></tr></thead><tbody>
        <tr><td>Spearman correlation</td><td>Price vs rating</td><td>rho = ${R.price_rating.rho.toFixed(2)} (${pText(R.price_rating.p)})</td></tr>
        <tr><td>Log-log regression</td><td>Price per item vs pack size, by type</td><td>${Math.round(-discounts[discounts.length - 1][1])}–${Math.round(-discounts[0][1])}% cheaper per item at double the pack</td></tr>
        <tr><td>Mann-Whitney U test</td><td>Japanese vs other brands, after removing type averages</td><td>${signed(R.japan.diff, 3)} stars (${pText(R.japan.p)})</td></tr>
        <tr><td>Regex aspect mining</td><td>Problems named in reviews</td><td>Top complaint: ${esc(lower(overallComplaints[0][0]))} (${Math.round(overallComplaints[0][1])}%)</td></tr>
        <tr><td>TF-IDF + logistic regression, 3-fold CV</td><td>Words separating 1–2 star from 4–5 star reviews</td><td>AUC ${tm.auc.toFixed(3)} (expected to be high: the words and the stars say the same thing)</td></tr>
        <tr><td>Gradient boosting, 5-fold CV</td><td>Flag listings rated under 4.2 stars</td><td>AUC ${m.auc.toFixed(3)} &plusmn; ${m.auc_sd.toFixed(3)}; base rate ${(m.base_rate * 100).toFixed(0)}%</td></tr>
        <tr><td>Review-date seasonality</td><td>Monthly pattern, 2013–2022</td><td>Peak month: ${peakMonth(R.seasonality.All)}</td></tr>
        </tbody></table></div></section>
      <figure class="panel"><figcaption><h3>What predicts a weak product?</h3><p>Permutation importance on a held-out 20%: how much AUC drops when one feature is shuffled.</p></figcaption>
        <div class="cv"><canvas id="m1" role="img" aria-label="Bar chart of feature importance"></canvas></div></figure>
      <section class="panel"><h3>Limitations</h3><ul class="limits">
        <li>Product types come from title keywords, so some listings are mislabelled.</li>
        <li>The review file is the start of the source file, not a random sample.</li>
        <li>Reviews are not sales, and the data covers Amazon only.</li>
        <li>Ratings bunch at 4–5 stars, which limits what they can show.</li>
        <li>Number of ratings predicts weak products partly because weak products attract fewer buyers. That is correlation, not cause.</li></ul>
        <p><b>Reproduce</b></p><pre>pip install -r requirements.txt
python analysis.py
python build_site.py</pre></section>`;
    const e = Object.entries(m.importance);
    draw('m1', hbar(e.map((x) => x[0]), e.map((x) => x[1]), C.blue, 'AUC drop when shuffled', { tip: (t) => t.raw.toFixed(3) }));
  }

  // ---------- router ----------
  const PAGES = { overview: ['Overview', renderOverview], findings: ['Findings', () => showFinding(currentFinding)],
                  reviews: ['Reviews', renderReviews], explorer: ['Explorer', renderExplorer], methods: ['Methods & data', renderMethods] };
  let current = null;
  $('nav').innerHTML = Object.entries(PAGES).map(([id, [name]]) => `<a href="#${id}" data-p="${id}">${esc(name)}</a>`).join('');

  function renderCurrent() { if (current) PAGES[current][1](); }

  function route(fromNav) {
    const want = location.hash.slice(1);
    const page = want in PAGES ? want : 'overview';
    current = page;
    document.querySelectorAll('.page').forEach((el) => el.classList.toggle('on', el.id === 'p-' + page));
    document.querySelectorAll('#nav a').forEach((a) => {
      if (a.dataset.p === page) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.title = (page === 'overview' ? '' : PAGES[page][0] + ' · ') + 'The Stationery Ledger';
    renderCurrent();
    if (fromNav) {
      const main = $('main');
      const top = main.getBoundingClientRect().top + window.scrollY - $('nav').offsetHeight;
      if (window.scrollY > top) window.scrollTo({ top, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      main.focus({ preventScroll: true });
    }
  }

  // ---------- boot ----------
  $('intro').textContent = `${fmt(R.n_products)} Amazon stationery listings from ${fmt(R.n_brands)} brands, and ${fmt(R.n_reviews)} customer reviews. ` +
    'What things cost, how they are rated, whether bulk packs pay off, and what buyers complain about.';
  $('foot').innerHTML = '<p>Source: Amazon Reviews 2023 (McAuley Lab, UC San Diego). Product types are assigned from title keywords, so some listings are mislabelled. ' +
    'The review sample is not random and is not a count of sales. Findings describe Amazon listings, not the whole stationery market, and are correlations, not causes.</p>';
  syncThemeButton();
  refreshChartTheme();
  addEventListener('hashchange', () => route(true));
  route(false);
})();
