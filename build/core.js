// ---------- data ----------
const ITEMS = DATA.items.map((a, i) => ({ id: i, name: a[0], pts: a[1], liquid: !!a[2], raw: i < DATA.raw }));
const POWER = ITEMS.length - 1;
const WATER = ITEMS.findIndex(i => i.name === 'Water');
const OIL = ITEMS.findIndex(i => i.name === 'Crude Oil');
const RECIPES = DATA.recipes.map((a, i) => ({
  id: i, name: a[0], alt: !!a[1], bld: DATA.buildings[a[2]], ins: a[3], outs: a[4], power: a[5],
  gen: a[4].some(o => o[0] === POWER)
}));
const EPS = 1e-7;
// Somersloop slots per building. A fully slotted building doubles its output for the same input at 4x power.
const SLOTS = { Constructor: 1, Smelter: 1, Assembler: 2, Foundry: 2, Refinery: 2, Converter: 2, Manufacturer: 4, Blender: 4, 'Particle Accelerator': 4, 'Quantum Encoder': 4 };
const AMPED = RECIPES.map(r => SLOTS[r.bld] && !r.gen ? Object.assign({}, r, { id: r.id + 10000, outs: r.outs.map(q => [q[0], q[1] * 2]), power: r.power * 4, amp: SLOTS[r.bld] }) : null);

// Total of each raw resource on the map per minute. "I want" plans spend the scarcest resources most carefully.
const LIMITS = { 'Iron Ore': 92100, 'Limestone': 69900, 'Coal': 42300, 'Copper Ore': 36900, 'Caterium Ore': 15000, 'Raw Quartz': 13500, 'Crude Oil': 12600, 'Bauxite': 12300, 'Nitrogen Gas': 12000, 'Sulfur': 10800, 'SAM': 10200, 'Uranium': 2100 };
const MINED = ITEMS.filter(i => LIMITS[i.name]);

// ---------- simplex: maximise c·x with Ax <= b, x >= 0, b >= 0 ----------
function simplex(A, b, c) {
  const m = A.length, n = c.length, W = n + m + 1;
  const T = [], basis = [];
  for (let i = 0; i < m; i++) {
    const row = new Float64Array(W);
    row.set(A[i]); row[n + i] = 1; row[W - 1] = b[i];
    T.push(row); basis.push(n + i);
  }
  const z = new Float64Array(W);
  for (let j = 0; j < n; j++) z[j] = -c[j];
  let degen = 0;
  for (let iter = 0; iter < 50000; iter++) {
    let e = -1;
    if (degen < 25) { let best = -1e-9; for (let j = 0; j < W - 1; j++) if (z[j] < best) { best = z[j]; e = j; } }
    else { for (let j = 0; j < W - 1; j++) if (z[j] < -1e-9) { e = j; break; } }
    if (e < 0) break;
    let l = -1, min = Infinity;
    for (let i = 0; i < m; i++) {
      const a = T[i][e];
      if (a > 1e-9) {
        const ratio = T[i][W - 1] / a;
        if (ratio < min - 1e-12 || (ratio <= min + 1e-12 && l >= 0 && basis[i] < basis[l])) { min = ratio; l = i; }
      }
    }
    if (l < 0) return { unbounded: true };
    degen = min < 1e-11 ? degen + 1 : 0;
    const pr = T[l], pv = pr[e];
    for (let j = 0; j < W; j++) pr[j] /= pv;
    for (let i = 0; i < m; i++) {
      if (i === l) continue;
      const row = T[i], f = row[e];
      if (f === 0) continue;
      for (let j = 0; j < W; j++) row[j] -= f * pr[j];
      if (row[W - 1] < 0 && row[W - 1] > -1e-9) row[W - 1] = 0;
    }
    const f = z[e];
    for (let j = 0; j < W; j++) z[j] -= f * pr[j];
    basis[l] = e;
  }
  const x = new Float64Array(n);
  for (let i = 0; i < m; i++) if (basis[i] < n) x[basis[i]] = Math.max(0, T[i][W - 1]);
  return { x };
}

// ---------- planning ----------
// supply: Map(itemId -> rate/min). free: Set(itemId) with no limit. allowed: recipe -> bool.
function reachable(supply, free, allowed) {
  const have = new Set(free);
  for (const [i, v] of supply) if (v > 0) have.add(i);
  const usable = new Set();
  let grew = true;
  while (grew) {
    grew = false;
    for (const r of RECIPES) {
      if (usable.has(r.id) || !allowed(r)) continue;
      if (r.ins.every(q => have.has(q[0]))) {
        usable.add(r.id); grew = true;
        for (const q of r.outs) have.add(q[0]);
      }
    }
  }
  return { have, usable };
}

function candidates(supply, free, allowed) {
  const { have } = reachable(supply, free, allowed);
  return [...have].filter(i => !free.has(i) && !(supply.get(i) > 0));
}

// opt.shards: Power Shards available (each adds 50% clock to one building, 3 per building at most).
// opt.sloops: Somersloops available.
function plan(supply, free, allowed, target, opt) {
  opt = opt || {};
  const shards = Math.max(0, Math.floor(opt.shards || 0)), want = Math.max(0, Math.floor(opt.sloops || 0));
  // Overclocking a Somersloop building stretches each Somersloop further, so try the boosted buildings at each clock tier
  const tiers = want > 0 && shards > 0 ? [2.5, 2, 1.5, 1] : [1];
  let best = null;
  for (const M of tiers) {
    let budget = want, raw = null;
    for (let tries = 0; tries < 14 && budget >= 0; tries++) {
      raw = planOnce(supply, free, allowed, target, M, budget, opt.cap);
      if (!raw || raw.unbounded) break;
      const over = ampLoops(raw, M) - want;
      if (over <= 0) break;
      budget = budget > 0 ? budget - Math.max(1, Math.min(over, Math.ceil(budget / 3))) : -1;   // whole buildings need whole Somersloops: tighten and retry
    }
    if (!raw) continue;
    if (raw.unbounded) return raw;
    const done = finish(raw, target, M, shards);
    if (done && (!best || done.rate > best.rate + 1e-6)) best = done;
  }
  return best;
}
const ampLoops = (raw, M) => raw.steps.reduce((a, s) => a + (s.r.amp ? s.r.amp * Math.ceil(s.x / M - 1e-6) : 0), 0);
const shardsFor = (x, n) => Math.max(0, Math.ceil(2 * (x - n) - 1e-6));
// Decide building counts: boosted buildings run at tier M, then spare shards remove the cheapest buildings elsewhere.
function finish(raw, target, M, budget) {
  const steps = raw.steps;
  let left = budget;
  for (const s of steps) { s.n = Math.ceil((s.r.amp ? s.x / M : s.x) - 1e-6); s.k = shardsFor(s.x, s.n); left -= s.k; }
  if (left < 0) return null;
  for (;;) {
    let pick = null, cost = Infinity;
    for (const s of steps) {
      if (s.n < 2) continue;
      const k = shardsFor(s.x, s.n - 1), c = k - s.k;
      if (k > 3 * (s.n - 1) || c > left) continue;
      if (c < cost || (c === cost && s.r.power > pick.r.power)) { pick = s; cost = c; }
    }
    if (!pick) break;
    pick.n--; pick.k += cost; left -= cost;
  }
  let powerUse = 0, shards = 0, sloops = 0;
  const pct = c => Number((c * 100).toFixed(2)) + '%';
  for (const s of steps) {
    const n = s.n, k = s.k, mult = s.r.gen ? 0 : s.r.power;
    if (k === 0) {
      s.clock = s.x / n; s.groups = [[n, s.clock]];
      s.clockText = Math.abs(s.clock - 1) < 5e-5 ? (n === 1 ? 'at 100%' : 'all at 100%') : n === 1 ? 'at ' + pct(s.clock) : `each at ${pct(s.clock)}`;   // one clock for the whole step, so it can be set once and copied
    } else {
      const q = Math.floor(k / n), r = k % n, lo = 1 + 0.5 * q, hi = lo + 0.5, slack = n * lo + 0.5 * r - s.x;
      const g = r > 0 ? [[n - r, lo], [r - 1, hi], [1, hi - slack]] : [[n - 1, lo], [1, lo - slack]];
      s.groups = [];
      for (const [c, v] of g) { if (c < 1) continue; const last = s.groups[s.groups.length - 1]; if (last && Math.abs(last[1] - v) < 5e-5) last[0] += c; else s.groups.push([c, v]); }
      s.clock = s.x / n;
      s.clockText = s.groups.length === 1 ? (n === 1 ? 'at ' : 'all at ') + pct(s.groups[0][1]) : s.groups.map(([c, v]) => `${c} at ${pct(v)}`).join(' + ');
    }
    s.mw = s.groups.reduce((a, [c, v]) => a + c * mult * Math.pow(v, 1.321929), 0);
    powerUse += s.mw; shards += k;
    if (s.r.amp) sloops += n * s.r.amp;
  }
  const rate = target === POWER ? raw.powerGen - powerUse : (raw.surplus.get(target) || 0);
  if (rate < 1e-6) return null;
  return Object.assign(raw, { target, rate, powerUse, shards, sloops });
}
// cap: when set, raw resources are not given. Any of them can be mined, and the total mined, each as a share of what the map holds, may not pass cap.
function planOnce(supply, free, allowed, target, M, budget, cap) {
  if (cap != null) supply = new Map(MINED.map(i => [i.id, 0]));
  const { have, usable } = reachable(cap != null ? new Map(MINED.map(i => [i.id, 1])) : supply, free, allowed);
  if (!have.has(target)) return null;
  // keep only recipes that can feed the target
  const need = new Set([target]), recs = [];
  const picked = new Set();
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of usable) {
      if (picked.has(id)) continue;
      const r = RECIPES[id];
      if (r.outs.some(q => need.has(q[0]))) {
        picked.add(id); recs.push(r); grew = true;
        for (const q of r.ins) need.add(q[0]);
      }
    }
  }
  if (budget > 0) for (const r of recs.slice()) if (AMPED[r.id]) recs.push(AMPED[r.id]);
  const rowOf = new Map(), b = [];
  const capRow = cap != null ? 0 : -1;
  if (cap != null) b.push(cap);
  const share = i => cap != null && LIMITS[ITEMS[i].name] ? 1e4 / LIMITS[ITEMS[i].name] : 0;   // scaled so the numbers sit near 1
  const row = i => {
    if (free.has(i) || share(i)) return -1;
    if (!rowOf.has(i)) { rowOf.set(i, b.length); b.push(supply.get(i) || 0); }
    return rowOf.get(i);
  };
  for (const r of recs) { r.ins.forEach(q => row(q[0])); r.outs.forEach(q => row(q[0])); }
  const n = recs.length, loopRow = budget > 0 ? b.length : -1;
  if (budget > 0) b.push(budget);
  const m = b.length, pw = 1;
  const A = []; for (let i = 0; i < m; i++) A.push(new Float64Array(n));
  const c = new Float64Array(n);
  recs.forEach((r, j) => {
    for (const q of r.ins) { const k = row(q[0]); if (k >= 0) A[k][j] += q[1]; if (share(q[0])) A[capRow][j] += q[1] * share(q[0]); if (q[0] === target) c[j] -= q[1]; }
    for (const q of r.outs) { const k = row(q[0]); if (k >= 0) A[k][j] -= q[1]; if (share(q[0])) A[capRow][j] -= q[1] * share(q[0]); if (q[0] === target) c[j] += q[1]; }
    if (r.amp) A[loopRow][j] = r.amp / M;
    if (target === POWER) c[j] -= r.power * pw;      // power target means net power
    c[j] -= 1e-6 * (1 + r.power * pw / 20);          // tie-break: fewer, cheaper machines
  });
  // with nothing given, every item row starts at zero and the solver stalls on ties; a trace of each item breaks them
  if (cap != null) for (let k = 1; k < b.length; k++) if (k !== loopRow) b[k] = 1e-8 * (1 + (k * 7919 % 1000) / 1000);
  const res = simplex(A, b, c);
  if (res.unbounded) return { unbounded: true };
  const steps = [];
  recs.forEach((r, j) => { if (res.x[j] > 2e-6) steps.push({ r, x: res.x[j] }); });   // below this a step rounds to no buildings
  // item balance
  const prod = new Map(), cons = new Map();
  const add = (m, i, v) => m.set(i, (m.get(i) || 0) + v);
  for (const s of steps) { s.r.ins.forEach(q => add(cons, q[0], q[1] * s.x)); s.r.outs.forEach(q => add(prod, q[0], q[1] * s.x)); }
  const used = new Map(), surplus = new Map();
  for (const i of new Set([...prod.keys(), ...cons.keys()])) {
    const p = prod.get(i) || 0, k = cons.get(i) || 0;
    if (k - p > EPS) used.set(i, k - p);
    if (p - k > EPS) surplus.set(i, p - k);
  }
  return { steps, used, surplus, prod, cons, powerGen: prod.get(POWER) || 0 };
}

// "I want": the plan that makes `rate` of target from the smallest share of the map's raw resources. Water is free.
function planFor(allow, target, rate, opt) {
  const allowed = r => allow(r) && !r.outs.some(q => LIMITS[ITEMS[q[0]].name]);   // mine ore, do not convert one ore into another
  const free = new Set([WATER]), go = cap => plan(null, free, allowed, target, Object.assign({}, opt, { cap }));
  const unit = plan(null, free, allowed, target, { cap: 1 });
  if (!unit || unit.unbounded || !(rate > 0)) return null;
  let hi = rate / unit.rate, p = go(hi);
  const ok = q => q && q.rate >= rate * (1 - 1e-6);
  if (ok(p) && p.rate <= rate * (1 + 1e-5)) return p;
  // boosts and underclocking bend the straight-line scaling, so close in on the smallest share that still reaches the rate
  let lo = hi / 3; hi *= 1.5;
  while (!ok(p = go(hi)) && hi < 1e6) hi *= 2;
  for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2, q = go(mid); if (ok(q)) { hi = mid; p = q; } else lo = mid; }
  return ok(p) ? p : null;
}
