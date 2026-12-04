// App Check: the admin tests the branch laptops' apps (AutoCAD, Blender, Premiere...) from a web page on this server.
// - Web page: http://SERVER:3000/app-check, signed in with a SalesKit account of a full-access branch (HO / ALL).
// - Laptops (Gigahertz Sales Tools 1.0.30+, electron/app-check.js) check in every 5 seconds on /api/app-check/poll,
//   get the list of apps when the admin pressed "Run test", and send each step and the results back.
// Everything is kept in <userData>/app-check: settings.json (apps to test, demo folder, schedules), laptops.json,
// runs.jsonl (every result), checks.jsonl (every scheduled check, app-check-schedule.js) and results.csv (one row
// per test, for Excel).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { compareSku, compareBanner } = require('../electron/laptop-sku');
const { cleanSchedules, scheduleFor, todayFor, csvRows, localDate, JOB_ID, kindOf, jobIds, mergeParts, windowFor, defaultChecks } = require('./app-check-schedule');

const ONLINE_MS = 20 * 1000;
// Reco Table target markets by DB hierarchy (as on Sales Tools' Reco Table, saleskit.html getSmtTargetMarket).
const RECO_MARKETS = [[5, 'AAA Gamers'], [4, 'Casual Gamers'], [3, 'Performance-driven Users'], [2, 'Productivity Users'], [1, 'Entry-level']];
// A laptop's SKU / item description for comparing (no LAP- prefix, letters and digits only); a banner's code may be
// cut short, so a long enough start of the other counts too.
const flatSku = (v) => String(v || '').trim().replace(/^lap[-_\s]*/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
const sameSku = (a, b) => Boolean(a && b) && (a === b || (Math.min(a.length, b.length) >= 30 && (a.startsWith(b) || b.startsWith(a))));
const DEFAULT_TARGETS = [
  { name: 'AutoCAD', keyword: 'autocad', mode: 'file', exts: ['.dwg'], wait: 120 },
  { name: 'Blender', keyword: 'blender', mode: 'file', exts: ['.blend'], wait: 90 },
  { name: 'Premiere Pro', keyword: 'premiere', mode: 'file', exts: ['.prproj'], wait: 180 },
  { name: "Assassin's Creed", keyword: 'assassin|mirage', mode: 'launch', exts: [], wait: 90 }
];

const text = (value, max = 60) => String(value ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);
const csvCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;

// "1.0.46" >= "1.0.43": compares version numbers part by part (an empty version is the oldest).
// A short id of a schedule key (what the laptop was sent and reports back with every check-in).
const keyId = (key) => (key ? crypto.createHash('sha1').update(String(key)).digest('hex').slice(0, 16) : '');

function atLeast(version, min) {
  const a = String(version || '').split('.').map(Number), b = String(min).split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return true;
}

function cleanTarget(t) {
  if (!t || typeof t !== 'object') return null;
  const name = text(t.name);
  const keyword = text(t.keyword, 120).toLowerCase();
  if (!name || !keyword) return null;
  const mode = t.mode === 'file' ? 'file' : 'launch';
  // file (optional): one exact file to open, as a file name ("Price list.xlsx", searched for on each laptop) or a
  // full path ("D:\APPLICATION DEMO\Price list.xlsx"). Its type is added to exts, so laptops before 1.0.33
  // (which do not know file) still open a file of that type.
  const file = mode === 'file' ? text(t.file, 260).replace(/^["']+|["']+$/g, '').trim() : '';
  const fileExt = path.extname(file).toLowerCase();
  const exts = mode === 'file'
    ? [...new Set([...(Array.isArray(t.exts) ? t.exts : String(t.exts || '').split(/[,\s]+/)), fileExt]
      .map((e) => text(e, 12).toLowerCase()).filter(Boolean).map((e) => (e.startsWith('.') ? e : `.${e}`)))]
    : [];
  if (mode === 'file' && !exts.length) return null;
  // segments (optional): LAPTOP DB's SEGMENT 2 values this app is tested on; none = every laptop.
  const segments = uniqueSegments(Array.isArray(t.segments) ? t.segments : []).slice(0, 20);
  return { name, keyword, mode, exts, ...(file ? { file } : {}), ...(segments.length ? { segments } : {}), wait: Math.min(600, Math.max(2, Math.round(Number(t.wait) || 90))) };
}

// Desktop check: always allowed (the Sales Tools shortcut), and the starting "also allowed" list.
const ALWAYS_ALLOWED = ['gigahertz sales tools|saleskit|sales tools'];
const DEFAULT_DESKTOP_ALLOWED = '';
// A laptop's desktop list as sent ([{ name, kind, target }]), kept short and printable.
function cleanDesktop(list) {
  return list.slice(0, 150).map((item) => ({
    name: text(item && item.name, 120),
    kind: ['app', 'web', 'file', 'folder'].includes(item && item.kind) ? item.kind : 'file',
    target: text(item && item.target, 160)
  })).filter((item) => item.name);
}

const segmentKey = (value) => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// Segment names once each (ignoring case and spacing), as first written.
function uniqueSegments(list) {
  const byKey = new Map();
  for (const value of list) {
    const name = text(value, 60).replace(/\s+/g, ' ');
    if (name && !byKey.has(segmentKey(name))) byKey.set(segmentKey(name), name);
  }
  return [...byKey.values()];
}

// The apps a laptop of this segment is tested on: those for every laptop and those ticked for its segment. A laptop
// without a segment (no Laptop SKU, or none in SEGMENT 2) is tested on every app.
function targetsForSegment(targets, segment) {
  const key = segmentKey(segment);
  if (!key) return targets;
  const list = targets.filter((t) => !t.segments || t.segments.some((s) => segmentKey(s) === key));
  return list.length ? list : targets;
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

// accounts: { login(username, password, address), logout(key), userForSession(key) } (server/users.js).
// canAdmin(user): who may use the web page. log(level, message): the server's activity log.
// getLogoPath(): the header logo file for the page's top bar (the LOGO sheet's, as on Sales Tools), or ''.
// lastAccountFor(computerName): the account last signed in on that laptop ({ username, branch }) from the server's
//   Devices list, or null. Used for the branch while nobody is signed in (sign-in page, or signed out by a restart).
function createAppCheck({ dataDir, accounts, canAdmin, log = () => {}, getLogoPath = () => '', lastAccountFor = () => null, listBranches = () => [], findSku = () => null, listSegments = () => [], showingFor = () => null, recoFor = () => null, recoAll = () => null, recordShowing = () => {} }) {
  // showingFor(name): what Sales Tools shows on that laptop now ({ text, since, idle, banner }, server/activity.js).
  // findSku(sku): that SKU in SalesKit's data ({ sku, brand, model, partNumber, segment }) or null, to compare it
  // with the brand and model Windows reports (laptop-sku.js); segment (LAPTOP DB's SEGMENT 2) picks its apps.
  // listSegments(): every SEGMENT 2 value in LAPTOP DB, for the page's app editor.
  // recordShowing(name, user, showing): what Sales Tools shows on that laptop, sent with a check-in (Devices → "Showing
  // now", as if the laptop had reported it).
  // recoFor(branch): that branch's Reco Table ({ table: RECO TABLE rows, db: DB sheet rows }) or null; recoAll():
  // every branch's.
  fs.mkdirSync(dataDir, { recursive: true });
  const F = {
    settings: path.join(dataDir, 'settings.json'),
    laptops: path.join(dataDir, 'laptops.json'),
    runs: path.join(dataDir, 'runs.jsonl'),
    csv: path.join(dataDir, 'results.csv'),
    checks: path.join(dataDir, 'checks.jsonl')
  };
  const pagePath = path.join(__dirname, 'app-check.html');

  const settings = readJson(F.settings, {});
  let targets = (Array.isArray(settings.targets) ? settings.targets : DEFAULT_TARGETS).map(cleanTarget).filter(Boolean);
  if (!targets.length) targets = DEFAULT_TARGETS;
  let demoFolder = text(settings.demoFolder, 260);
  // Desktop check: besides the apps to test, what else may sit on a laptop's desktop (names or words, one per line
  // or comma; | for alternatives). Sales Tools itself always may.
  let desktopAllowed = typeof settings.desktopAllowed === 'string' ? settings.desktopAllowed : DEFAULT_DESKTOP_ALLOWED;
  // Daily check and App tests schedules (app-check-schedule.js).
  let schedules = cleanSchedules(settings.schedules, settings.schedules);
  const saveSettings = () => fs.writeFileSync(F.settings, JSON.stringify({ targets, demoFolder, desktopAllowed, schedules }, null, 2));
  const readLines = (file) => {
    try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)); } catch { return []; }
  };
  // The scheduled checks reported lately (all of them stay in checks.jsonl).
  let checks = readLines(F.checks).slice(-2000);

  // The laptop's desktop against the rules: { status: 'ok' | 'check' | 'unknown', extra: [names of apps and website
  // links that are not allowed], missing: [apps to test for its segment with no shortcut], other: [files and
  // folders], at }.
  function desktopCheck(l) {
    if (!l.desktop) return { status: 'unknown', extra: [], missing: [], other: [] };
    const words = (keyword) => String(keyword || '').toLowerCase().split('|').map((w) => w.trim()).filter(Boolean);
    const fits = (item, keyword) => words(keyword).some((w) => `${item.name} ${item.target}`.toLowerCase().includes(w));
    const allowed = [...targets.map((t) => t.keyword), ...ALWAYS_ALLOWED, ...desktopAllowed.split(/[\n,]+/)].filter((k) => words(k).length);
    const apps = l.desktop.items.filter((item) => item.kind === 'app' || item.kind === 'web');
    const extra = apps.filter((item) => !allowed.some((k) => fits(item, k))).map((item) => item.name);
    // The allowed apps and website links that are on the desktop (shown with the rest).
    const present = apps.filter((item) => allowed.some((k) => fits(item, k))).map((item) => item.name);
    const need = targetsForSegment(targets, segmentOf(l));
    const missing = need.filter((t) => !apps.some((item) => fits(item, t.keyword))).map((t) => t.name);
    const other = l.desktop.items.filter((item) => item.kind === 'file' || item.kind === 'folder').map((item) => item.name);
    return { status: extra.length || missing.length ? 'check' : 'ok', present, extra, missing, other, need: need.length, at: l.desktop.at };
  }

  let history = [];
  try {
    history = fs.readFileSync(F.runs, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)).slice(-500);
  } catch { /* none yet */ }

  // Laptops are saved so the list survives a restart; what each one is doing right now is kept in memory only.
  const laptops = new Map();
  for (const l of readJson(F.laptops, [])) if (l && l.name) laptops.set(l.name, { ...l, command: null, current: null });
  let laptopsDirty = false;
  function saveLaptops() {
    if (!laptopsDirty) return;
    laptopsDirty = false;
    const list = [...laptops.values()].map(({ name, branch, assignedBranch, user, version, make, model, sku, lastSeen, desktop, schedHas, schedAt }) => ({ name, branch, assignedBranch, user, version, make, model, sku, lastSeen, desktop, schedHas, schedAt }));
    try { fs.writeFileSync(F.laptops, JSON.stringify(list, null, 1)); } catch { laptopsDirty = true; }
  }
  const saveTimer = setInterval(saveLaptops, 30 * 1000);
  saveTimer.unref?.();

  // seen: false for results sent late (kept on the laptop while the server was unreachable). The branch is kept
  // while nobody is signed in on the laptop; brand and model come from the X-SalesKit-Make / -Model headers.
  function touch(body, user, device = {}, seen = true) {
    const name = text(body.laptop, 80);
    if (!laptops.has(name)) laptops.set(name, { name, branch: '', user: '', version: '', make: '', model: '', sku: '', lastSeen: 0, command: null, current: null });
    const l = laptops.get(name);
    const known = user ? null : lastAccountFor(name);
    const fields = { branch: user ? user.branch : (known && known.branch) || '', user: user ? user.username : '', version: body.version, make: device.make, model: device.model, sku: device.sku };
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined || text(value) === l[key] || (['branch', 'make', 'model', 'sku'].includes(key) && !text(value))) continue;
      l[key] = text(value);
      laptopsDirty = true;
    }
    if (seen) {
      if (!l.lastSeen) laptopsDirty = true;
      l.lastSeen = Date.now();
    }
    return l;
  }
  const running = (l) => Boolean(l.current && !l.current.finished);
  // The typed SKU against the laptop Windows reports: { status: none | unknown | nodevice | brand | model | match,
  // brand, model } (brand and model: what SalesKit's data says that SKU is).
  const skuEntry = (l) => {
    try { return l.sku ? findSku(l.sku) : null; } catch { return null; } // no database yet
  };
  function skuCheckOf(l) {
    return compareSku(l.sku, skuEntry(l), { make: l.make, model: l.model });
  }
  // The laptop's SEGMENT 2 (from its Laptop SKU), or ''.
  const segmentOf = (l) => text((skuEntry(l) || {}).segment, 60);
  // A laptop's branch: the one the admin set on the page, else the signed-in account's, else the account last
  // signed in on it (Devices list). source says which, for the page.
  // Reco Table (the Daily check's Reco table check and the Reco Table tab): is every Reco Table slot of a branch (each
  // target market's Exceed / Meet / Budget) on a banner at the branch? A slot counts when its laptop (RECO TABLE's
  // pick, or the DB sheet's laptop or one of its alternatives) is on the banner of an online laptop of that branch.
  // The branch's slots from its Reco Table ({ table, db }): [{ name, market, tier, items: [{ sku, label, kind }] }]
  // (kind: 'pick' RECO TABLE, 'db' the DB sheet's laptop, 'alt' an alternative), each laptop once.
  function recoSlots(data) {
    const up = (v) => String(v || '').trim().toUpperCase();
    const slots = [];
    for (const [hierarchy, market] of RECO_MARKETS) {
      for (const tier of ['EXCEED', 'MEET', 'BUDGET']) {
        const items = [];
        const add = (label, kind) => { const sku = flatSku(label); if (sku && !items.some((i) => sameSku(i.sku, sku))) items.push({ sku, label: text(label, 160), kind }); };
        for (const r of data.table || []) if (up(r['TARGET MARKET']) === up(market) && up(r.TAG) === tier) add(r['ITEM DESCRIPTION'], 'pick');
        for (const r of data.db || []) if (Number(r.hierarchy) === hierarchy && up(r.tag) === tier) add(r.item, 'db');
        for (const r of data.db || []) if (Number(r.hierarchy) === hierarchy && up(r.tag) === `ALTERNATIVE ${tier}`) add(r.item, 'alt');
        const word = tier[0] + tier.slice(1).toLowerCase();
        if (items.length) slots.push({ name: `${market} · ${word}`, market, tier: word, items });
      }
    }
    return slots;
  }
  // What the laptops of a branch show: [{ laptop, sku, item, code, offline, lastSeen }] (laptops showing no banner
  // left out). An offline laptop (no Wi-Fi, Sales Tools closed) counts with the last banner it reported, when it
  // checked in today; offline: true and lastSeen say so. The server keeps that last report until it restarts.
  // skip: a laptop whose banner comes from its own report instead.
  function bannersAt(branch, skip) {
    const out = [];
    const now = Date.now();
    const today = new Date(now).toDateString();
    for (const l of laptops.values()) {
      if (l === skip || !l.lastSeen || branchOf(l).branch !== branch) continue;
      const offline = now - l.lastSeen >= ONLINE_MS;
      if (offline && new Date(l.lastSeen).toDateString() !== today) continue;
      let s = null;
      try { s = showingFor(l.name); } catch { s = null; }
      const banner = bannerOf(l, s);
      if (banner) out.push(offline ? { ...banner, offline: true, lastSeen: l.lastSeen } : banner);
    }
    return out;
  }
  const bannerOf = (l, s) => (s && (s.kind || s.banner) && flatSku(s.code) ? { laptop: l.name, sku: l.sku || '', item: text(s.item, 160), code: flatSku(s.code) } : null);
  // A branch's slots against the banners: { status: 'ok' | 'check', shown, total, missing: [slot names], banners,
  // offline (banners from offline laptops), seen ({ laptop: lastSeen } of those laptops), slots: [{ name, market,
  // tier, on: [laptop names], items: [{ label, kind, on }] }], screens: [{ laptop, sku, item, offline, lastSeen,
  // reco: slot names }] } or undefined (no Reco Table for the branch).
  function recoStatus(data, banners) {
    const slots = recoSlots(data || {});
    if (!slots.length) return undefined;
    const showing = (item) => banners.filter((b) => sameSku(item.sku, b.code));
    const out = slots.map((slot) => {
      const items = slot.items.map((item) => ({ label: item.label, kind: item.kind, on: showing(item).map((b) => b.laptop) }));
      return { name: slot.name, market: slot.market, tier: slot.tier, on: [...new Set(items.flatMap((i) => i.on))], items };
    });
    const missing = out.filter((slot) => !slot.on.length).map((slot) => slot.name);
    const screens = banners.map((b) => ({ laptop: b.laptop, sku: b.sku, item: b.item, offline: Boolean(b.offline), lastSeen: b.lastSeen || 0, reco: slots.filter((slot) => slot.items.some((i) => sameSku(i.sku, b.code))).map((slot) => slot.name) }));
    const off = banners.filter((b) => b.offline);
    return { status: missing.length ? 'check' : 'ok', shown: out.length - missing.length, total: out.length, missing, banners: banners.length, offline: off.length, seen: Object.fromEntries(off.map((b) => [b.laptop, b.lastSeen])), slots: out, screens };
  }
  // The Daily check's part: this laptop's banner from its report, the branch's other laptops' from now (offline ones:
  // their last banner today).
  function recoCheck(l, branch, showing) {
    let data = null;
    try { data = branch ? recoFor(branch) : null; } catch { data = null; }
    const mine = bannerOf(l, showing);
    const r = data ? recoStatus(data, [...(mine ? [mine] : []), ...bannersAt(branch, l)]) : undefined;
    return r && { status: r.status, shown: r.shown, total: r.total, missing: r.missing, banners: r.banners, offline: r.offline };
  }

  function branchOf(l) {
    if (l.assignedBranch) return { branch: l.assignedBranch, source: 'set' };
    if (l.branch) return { branch: l.branch, source: 'account' };
    const known = lastAccountFor(l.name);
    return known && known.branch ? { branch: String(known.branch).toUpperCase(), source: 'account' } : { branch: '', source: '' };
  }

  // For the schedules' rules and times (app-check-schedule.js): every segment, sorted (read at most once a minute),
  // where the laptop's SKU is on its branch's Reco Table ([{ market, tier }], each branch's table kept a minute), and
  // the laptop as the rules see it ({ name, branch, segment, reco }; reco read only when a rule asks for it).
  let segmentCache = { at: 0, list: [] };
  function segmentList() {
    if (Date.now() - segmentCache.at < 60000) return segmentCache.list;
    let list = [];
    try { list = listSegments(); } catch { /* no database yet */ }
    segmentCache = { at: Date.now(), list: uniqueSegments([...list, ...targets.flatMap((t) => t.segments || [])]).sort() };
    return segmentCache.list;
  }
  const recoCache = new Map();
  function recoOf(l, branch) {
    const sku = flatSku(l.sku);
    if (!sku || !branch) return [];
    let entry = recoCache.get(branch);
    if (!entry || Date.now() - entry.at > 60000) {
      let data = null;
      try { data = recoFor(branch); } catch { data = null; }
      entry = { at: Date.now(), slots: data ? recoSlots(data) : [] };
      recoCache.set(branch, entry);
    }
    return entry.slots.filter((slot) => slot.items.some((i) => sameSku(i.sku, sku))).map((slot) => ({ market: slot.market, tier: slot.tier }));
  }
  function laptopInfo(l) {
    const { branch } = branchOf(l);
    let reco;
    return { name: l.name, branch, segment: segmentOf(l), get reco() { if (reco === undefined) reco = recoOf(l, branch); return reco; } };
  }

  // results.csv: when the list of apps changes, the old file is kept under another name and a new one starts.
  const csvHeader = () => ['Time', 'Laptop', 'Branch', ...targets.map((t) => t.name), 'Overall'].map(csvCell).join(',');
  function appendCsv(run) {
    const head = csvHeader();
    if (fs.existsSync(F.csv) && fs.readFileSync(F.csv, 'utf8').split('\n')[0] !== head) {
      fs.renameSync(F.csv, path.join(dataDir, `results-until-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.csv`));
    }
    if (!fs.existsSync(F.csv)) fs.writeFileSync(F.csv, `${head}\n`);
    const by = Object.fromEntries(run.results.map((r) => [r.target, r.status]));
    const row = [new Date(run.time).toLocaleString(), run.laptop, run.branch, ...targets.map((t) => by[t.name] || 'no result'), passed(run) ? 'PASS' : 'CHECK'];
    fs.appendFileSync(F.csv, `${row.map(csvCell).join(',')}\n`);
  }
  const passed = (run) => run.results.length > 0 && run.results.every((r) => r.status === 'ok');

  // ---------- Laptops: POST /api/app-check/<route> (after the app token check) ----------
  // user: the SalesKit account signed in on the laptop, or null on the sign-in page.
  // device: { make, model } of the laptop (electron/device-info.js), e.g. { make: 'Lenovo', model: 'IdeaPad 5 14ALC05' }.
  function handleLaptop(route, body, user, device = {}) {
    if (!body || typeof body !== 'object' || !text(body.laptop)) return { status: 400, body: { error: 'Bad request.' } };
    if (route === 'poll') {
      const l = touch(body, user, device);
      // What is on its desktop (Sales Tools 1.0.36+), sent when it changes; needDesktop asks for it again (after the
      // server lost it, or before the laptop ever sent it).
      if (Array.isArray(body.desktop)) {
        l.desktop = { items: cleanDesktop(body.desktop), at: Date.now() };
        laptopsDirty = true;
      }
      // What Sales Tools shows (1.0.55+), sent when the server asked for it with needShowing: the laptop reports its
      // screen only when it changes, so after the server restarted it does not know what a laptop that stays on the
      // same banner shows. Only while someone is signed in (as the laptop's own reports).
      if (user && body.showing && typeof body.showing === 'object') {
        try { recordShowing(l.name, user, body.showing); } catch { /* not recorded */ }
      }
      let needShowing = false;
      try { needShowing = Boolean(user) && !showingFor(l.name); } catch { needShowing = false; }
      // The laptop's schedule (Sales Tools 1.0.43+), sent when it is not the one the laptop already has.
      const mine = scheduleFor(schedules, laptopInfo(l), segmentList());
      const scheduleKey = JSON.stringify(mine);
      // The schedule the laptop holds (the key it reports with every check-in) and since when: the Schedules tab
      // shows whether each laptop received the current one.
      const has = keyId(typeof body.scheduleKey === 'string' ? body.scheduleKey : '');
      if (has !== (l.schedHas || '')) {
        l.schedHas = has;
        l.schedAt = Date.now();
        laptopsDirty = true;
      }
      const reply = (answer) => ({ status: 200, body: { ...answer, needDesktop: !l.desktop, needShowing, ...(body.scheduleKey !== scheduleKey ? { schedule: { ...mine, key: scheduleKey } } : {}) } });
      // Cancel test on the page: a testing laptop (1.0.36+) stops after the app it is on; one that already
      // finished has nothing to stop.
      if (l.command === 'stop') {
        l.command = null;
        return reply({ command: body.busy ? 'stop' : null });
      }
      // "Run now" on the Schedules tab: the laptop runs that check at once (any time, idle or not). "check:test" is Run
      // test on the Laptops tab: the same check as the schedules, all of it (banner, desktop, then the apps).
      if (!body.busy && typeof l.command === 'string' && l.command.startsWith('check:')) {
        const full = l.command === 'check:test';
        const id = full ? 'daily' : l.command.slice(6);
        l.command = null;
        // Run test uses the first Daily check's times; a schedule deleted since asks nothing.
        const s = schedules[id] || (full ? cleanSchedules({}).daily : null);
        if (!s) return reply({ command: null });
        const daily = kindOf(id) === 'daily';
        const checksOf = full ? ['banner', 'desktop', 'reco', 'apps'] : s.checks || defaultChecks(daily ? 'daily' : 'apps', s.includeApps);
        // The laptop's own window (its branch's time); a skipped branch the schedule's.
        const w = (!full && windowFor(s, laptopInfo(l), segmentList())) || s;
        return reply({ command: 'check', job: { id, days: [0, 1, 2, 3, 4, 5, 6], start: w.start, end: w.end, checks: checksOf } });
      }
      // A laptop busy with a test gets the command on its next check-in after the test.
      if (body.busy || l.command !== 'run') return reply({ command: null });
      l.command = null;
      return reply({ command: 'run', targets: targetsForSegment(targets, segmentOf(l)).map(({ segments, ...t }) => t), demoFolder });
    }
    if (route === 'event') {
      const l = touch(body, user, device);
      if (body.type === 'start') {
        l.current = { runId: body.runId, startedAt: Date.now(), finished: false, targets: Object.fromEntries((Array.isArray(body.targets) ? body.targets : []).slice(0, 40).map((n) => [text(n), { status: 'waiting', detail: '' }])) };
      } else if (l.current && body.type === 'step' && body.target) {
        // Each app is timed from its first "testing" step to its result (startedAt / ms, server clock).
        const name = text(body.target);
        const before = l.current.targets[name] || {};
        const status = text(body.status, 20);
        const entry = { status, detail: text(body.detail, 300), startedAt: before.startedAt, ms: before.ms };
        if (status === 'testing' && !entry.startedAt) entry.startedAt = Date.now();
        if (!['testing', 'waiting'].includes(status) && entry.startedAt && entry.ms === undefined) entry.ms = Date.now() - entry.startedAt;
        l.current.targets[name] = entry;
      } else if (l.current && body.type === 'finish') {
        l.current.finished = true;
        if (!l.current.ms) l.current.ms = Date.now() - l.current.startedAt;
      }
      return { status: 200, body: { ok: true } };
    }
    if (route === 'results') {
      if (!Array.isArray(body.results)) return { status: 400, body: { error: 'Missing results.' } };
      const l = touch(body, user, device, false);
      const run = {
        laptop: l.name,
        make: l.make,
        model: l.model,
        sku: l.sku || undefined,
        branch: l.assignedBranch || text(body.branch) || branchOf(l).branch,
        user: text(body.user),
        version: text(body.version, 20),
        time: Number.isNaN(Date.parse(body.time)) ? new Date().toISOString() : new Date(body.time).toISOString(),
        stoppedOnLaptop: Boolean(body.stoppedOnLaptop),
        stoppedByAdmin: Boolean(body.stoppedByAdmin) || undefined,
        // A scheduled check's app tests (its schedule id: 'daily', 'apps', 'daily-x'...); none for a test started from
        // the Laptops tab.
        job: JOB_ID.test(String(body.job || '')) ? body.job : undefined,
        results: body.results.slice(0, 40).map((r) => ({ target: text(r && r.target), app: text(r && r.app, 120), status: text(r && r.status, 20), detail: text(r && r.detail, 300) }))
      };
      // How long it ran: the server timed this test while it ran (results come just before the "finish" step).
      // Results sent late, from a laptop that could not reach the server, have no times.
      const live = l.current && !l.current.finished ? l.current : null;
      if (live && Math.abs(Date.parse(run.time) - Date.now()) < 2 * 60 * 1000) {
        run.startedAt = new Date(live.startedAt).toISOString();
        run.durationMs = Date.now() - live.startedAt;
        for (const r of run.results) {
          const t = live.targets[r.target];
          if (t && t.ms !== undefined) r.ms = t.ms;
        }
      }
      fs.appendFileSync(F.runs, `${JSON.stringify(run)}\n`);
      history.push(run);
      if (history.length > 500) history = history.slice(-500);
      appendCsv(run);
      const brandModel = [run.make, run.model].filter(Boolean).join(' ');
      log(passed(run) ? 'success' : 'warning', `App test on ${[run.branch, brandModel].filter(Boolean).join(' - ') || run.laptop} (${run.laptop}): ${run.results.map((r) => `${r.target} ${r.status}`).join(', ')}`);
      return { status: 200, body: { ok: true } };
    }
    // Scheduled checks (Sales Tools 1.0.43+, electron/app-check.js):
    // { phase: 'start', job } → the apps to test when the check includes them;
    // { phase: 'done' | 'interrupted' | 'missed', job, date, trigger, wifi, reason, showing, desktop, apps } → saved.
    if (route === 'check') {
      const l = touch(body, user, device, body.phase !== 'missed');
      // The schedule's id (any Daily check or App tests schedule, also one deleted since).
      const job = JOB_ID.test(String(body.job || '')) ? body.job : '';
      if (!job) return { status: 400, body: { error: 'Unknown check.' } };
      if (body.phase === 'start') {
        return { status: 200, body: { ok: true, targets: targetsForSegment(targets, segmentOf(l)).map(({ segments, ...t }) => t), demoFolder } };
      }
      if (!['done', 'interrupted', 'missed'].includes(body.phase)) return { status: 400, body: { error: 'Bad request.' } };
      if (Array.isArray(body.desktop)) {
        l.desktop = { items: cleanDesktop(body.desktop), at: Date.now() };
        laptopsDirty = true;
      }
      const at = Number.isNaN(Date.parse(body.time)) ? new Date() : new Date(body.time);
      const check = {
        time: at.toISOString(),
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(body.date)) ? body.date : localDate(at),
        job,
        trigger: body.trigger === 'now' ? 'now' : 'schedule',
        // The schedule's time window ("13:45-13:47") and the part: 'basic' (banner and desktop) or 'apps'.
        window: /^\d\d:\d\d-\d\d:\d\d$/.test(String(body.window)) ? body.window : undefined,
        part: ['basic', 'apps'].includes(body.part) ? body.part : undefined,
        status: body.phase,
        reason: text(body.reason, 200) || undefined,
        laptop: l.name,
        branch: branchOf(l).branch,
        sku: l.sku || undefined,
        make: l.make,
        model: l.model,
        user: text(body.user),
        version: text(body.version, 20),
        wifi: text(body.wifi, 120) || undefined
      };
      if (body.phase !== 'missed') {
        // Banner, desktop and Reco table: the first part of a check only (the app tests part sends no screen), each
        // when the schedule has it (server 1.0.83), or when Sales Tools sent the screen or desktop for it (Run test).
        const sch = schedules[job];
        const want = sch && sch.checks ? sch.checks : defaultChecks(kindOf(job), sch && sch.includeApps);
        if (check.part === 'basic' || (!check.part && kindOf(job) === 'daily')) {
          const sent = body.showing && typeof body.showing === 'object' ? body.showing : null;
          if (want.includes('banner') || 'showing' in body) {
            // The banner on screen at the check (what Sales Tools reported), against the laptop's SKU.
            const s = sent || {};
            const banner = { banner: Boolean(s.kind), code: text(s.code), item: text(s.item, 160) };
            check.banner = { status: banner.banner ? compareBanner(banner, l.sku, skuEntry(l)).status : 'nobanner', item: banner.item || undefined };
          }
          if (want.includes('desktop') || Array.isArray(body.desktop)) {
            const d = desktopCheck(l);
            check.desktop = { status: d.status, extra: d.extra, missing: d.missing, need: d.need };
          }
          if (want.includes('reco')) {
            // This laptop's screen: what it sent, else what it shows now (a schedule without the banner check).
            let s = sent;
            if (!s) { try { s = showingFor(l.name) || {}; } catch { s = {}; } }
            check.reco = recoCheck(l, check.branch, s);
          }
        }
        if (Array.isArray(body.apps)) {
          check.apps = body.apps.slice(0, 40).map((r) => ({ target: text(r && r.target), status: text(r && r.status, 20), detail: text(r && r.detail, 300), ...(Number.isFinite(r && r.ms) ? { ms: r.ms } : {}) }));
        }
        check.appsNote = text(body.appsNote, 160) || undefined;
      }
      fs.appendFileSync(F.checks, `${JSON.stringify(check)}\n`);
      checks.push(check);
      if (checks.length > 2000) checks = checks.slice(-2000);
      const what = { daily: 'Daily check', apps: 'Scheduled app tests' }[job];
      log(check.status === 'done' ? 'info' : 'warning', `${what} on ${[check.branch, l.name].filter(Boolean).join(' - ')}: ${check.status}${check.reason ? ` (${check.reason})` : ''}`);
      return { status: 200, body: { ok: true } };
    }
    return { status: 404, body: { error: 'Not found.' } };
  }

  // ---------- Web page: /app-check and /app-check/api/* (no app token; the admin signs in) ----------
  function send(response, status, value) {
    response.writeHead(status, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(value));
  }
  function readBody(request) {
    return new Promise((resolve) => {
      let raw = '';
      request.on('data', (chunk) => {
        raw += chunk;
        if (raw.length > 64 * 1024) request.destroy();
      });
      request.on('end', () => { try { resolve(JSON.parse(raw || '{}')); } catch { resolve(null); } });
      request.on('error', () => resolve(null));
    });
  }

  async function handleAdmin(request, response, url, address) {
    const route = url.pathname.replace(/\/+$/, '') || '/';
    if (request.method === 'GET' && route === '/app-check') {
      response.writeHead(200, {
        'Cache-Control': 'no-store',
        'Content-Type': 'text/html; charset=utf-8',
        'X-Frame-Options': 'DENY',
        'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'"
      });
      response.end(fs.readFileSync(pagePath));
      return;
    }
    if (request.method === 'GET' && route === '/app-check/logo.png') {
      const file = getLogoPath();
      if (!file || !fs.existsSync(file)) return send(response, 404, { error: 'No logo.' });
      response.writeHead(200, { 'Cache-Control': 'max-age=3600', 'Content-Type': 'image/png' });
      response.end(fs.readFileSync(file));
      return;
    }
    if (request.method !== 'GET' && request.method !== 'POST') return send(response, 405, { error: 'Not allowed.' });

    if (route === '/app-check/api/login' && request.method === 'POST') {
      const body = await readBody(request);
      try {
        const result = accounts.login(body && body.username, body && body.password, address.replace(/^::ffff:/, ''));
        if (!canAdmin(result.user)) {
          accounts.logout(result.sessionKey);
          return send(response, 403, { error: 'Only head office accounts (HO / ALL) can use App tests.' });
        }
        log('info', `${result.user.displayName} opened App tests`);
        return send(response, 200, { sessionKey: result.sessionKey, user: { username: result.user.username, displayName: result.user.displayName } });
      } catch (error) {
        return send(response, error.code === 'locked' ? 429 : 401, { error: error.message });
      }
    }

    const user = accounts.userForSession(request.headers['x-saleskit-session']);
    if (!user || !canAdmin(user)) return send(response, 401, { error: 'Please sign in.', code: 'login_required' });

    if (route === '/app-check/api/logout' && request.method === 'POST') {
      accounts.logout(request.headers['x-saleskit-session']);
      return send(response, 200, { ok: true });
    }
    // Every check and test (scheduled and manual) between two dates, one row each with a column per app (the History
    // tab's download and the Schedules tab's export): ?from=YYYY-MM-DD&to=YYYY-MM-DD&branch=&type=&result=.
    // results.csv (older pages) is the same file.
    if ((route === '/app-check/api/checks.csv' || route === '/app-check/api/results.csv') && request.method === 'GET') {
      const q = url.searchParams;
      const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? v : '');
      const list = [...laptops.values()].map((l) => Object.defineProperties({ sku: l.sku, make: l.make, model: l.model }, Object.getOwnPropertyDescriptors(laptopInfo(l))));
      const rows = csvRows({ segments: segmentList(), checks: readLines(F.checks), runs: readLines(F.runs), schedules, laptops: list, from: day(q.get('from')), to: day(q.get('to')), branch: text(q.get('branch'), 40).toUpperCase(), type: ['daily', 'apps', 'manual'].includes(q.get('type')) ? q.get('type') : '', result: ['PASS', 'CHECK'].includes(q.get('result')) ? q.get('result') : '', segmentFor: (sku) => segmentOf({ sku }) });
      response.writeHead(200, { 'Cache-Control': 'no-store', 'Content-Type': 'text/csv; charset=utf-8' });
      response.end(`\ufeff${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`);
      return;
    }
    // Reco Table tab: every branch with a Reco Table, live ({ branches: [{ branch, laptops, online, ...recoStatus }] }).
    if (route === '/app-check/api/reco' && request.method === 'GET') {
      let all = null;
      try { all = recoAll(); } catch { all = null; }
      if (!all) return send(response, 200, { branches: [] });
      const up = (v) => String(v || '').trim().toUpperCase();
      const names = [...new Set([...(all.table || []).map((r) => up(r.BR)), ...(all.db || []).map((r) => up(r.branch))].filter(Boolean))].sort();
      const now = Date.now();
      const branches = names.map((branch) => {
        const mine = [...laptops.values()].filter((l) => branchOf(l).branch === branch);
        const r = recoStatus({ table: (all.table || []).filter((row) => up(row.BR) === branch), db: (all.db || []).filter((row) => up(row.branch) === branch) }, bannersAt(branch));
        return r && { branch, laptops: mine.length, online: mine.filter((l) => now - l.lastSeen < ONLINE_MS).length, ...r };
      }).filter(Boolean);
      return send(response, 200, { branches });
    }
    if (route === '/app-check/api/state' && request.method === 'GET') {
      const now = Date.now();
      const lastRun = new Map();
      // Each laptop's last test, with every app's result, for the list's app columns.
      for (const run of history) {
        if (run.removed) continue;
        const seen = lastRun.get(run.laptop);
        if (seen && Date.parse(seen.time) > Date.parse(run.time)) continue; // a late result of an older test
        lastRun.set(run.laptop, { time: run.time, pass: passed(run), stoppedOnLaptop: run.stoppedOnLaptop, stoppedByAdmin: run.stoppedByAdmin, startedAt: run.startedAt, durationMs: run.durationMs, results: run.results });
      }
      // Monitoring: each laptop's latest known result per app (a test stopped before an app was tested says nothing
      // about it, so the result before it counts). { laptop: { app: { status, time } } }.
      const appStatus = new Map();
      for (const run of history) {
        if (run.removed) continue;
        const byApp = appStatus.get(run.laptop) || {};
        for (const r of run.results) {
          if (!r.target || r.status === 'stopped') continue;
          const seen = byApp[r.target];
          if (!seen || Date.parse(seen.time) <= Date.parse(run.time)) byApp[r.target] = { status: r.status, time: run.time };
        }
        appStatus.set(run.laptop, byApp);
      }
      // reco: where each laptop's Laptop SKU is on its branch's Reco Table: [{ market, tier }] (pick, DB laptop or
      // alternative), for choosing Reco Table laptops to test or schedule (recoOf).
      const segs = segmentList();
      const list = [...laptops.values()]
        .map((l) => ({ l, ...branchOf(l) }))
        .sort((a, b) => (a.branch || '~').localeCompare(b.branch || '~') || a.l.name.localeCompare(b.l.name))
        .map(({ l, branch, source }) => {
          const segment = segmentOf(l);
          let showing = null;
          try { showing = now - l.lastSeen < ONLINE_MS ? showingFor(l.name) : null; } catch { /* not reported */ }
          // Is the banner on screen this laptop's own (its Laptop SKU)?
          if (showing && showing.banner) showing = { ...showing, check: compareBanner(showing, l.sku, skuEntry(l)).status };
          const reco = recoOf(l, branch);
          // Did the laptop receive its current schedule? 'ok' (it holds it), 'none' (it holds it: nothing to run),
          // 'waiting' (not yet: it gets it at its next check-in), 'old' (Sales Tools before 1.0.43 has no schedules).
          const mine = scheduleFor(schedules, { name: l.name, branch, segment, reco }, segs);
          const sched = !atLeast(l.version, '1.0.43') ? 'old' : l.schedHas === keyId(JSON.stringify(mine)) ? (mine.jobs.length ? 'ok' : 'none') : 'waiting';
          return { schedule: { status: sched, at: l.schedAt || 0, jobs: mine.jobs.map((j) => j.id) }, today: todayFor(schedules, { name: l.name, branch, segment, reco }, checks, new Date(), segs), showing, reco, name: l.name, branch, branchSource: source, user: l.user, version: l.version, make: l.make, model: l.model, sku: l.sku || '', skuCheck: skuCheckOf(l), desktop: desktopCheck(l), segment, apps: targetsForSegment(targets, segment).map((t) => t.name), online: now - l.lastSeen < ONLINE_MS, lastSeen: l.lastSeen, current: l.current, waiting: Boolean(l.command), last: lastRun.get(l.name) || null, appStatus: appStatus.get(l.name) || {} };
        });
      const segments = segs;
      // Branches to choose from when setting a laptop's branch: SalesKit's branch list, HO, and any in use.
      let branches = [];
      try { branches = listBranches(); } catch { /* no database yet */ }
      branches = [...new Set(['HO', ...branches, ...list.map((l) => l.branch)].filter(Boolean).map((b) => String(b).toUpperCase()))].sort();
      return send(response, 200, { now: Date.now(), me: user.displayName, laptops: list, branches, history: history.filter((h) => !h.removed).sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).slice(0, 100), targets, segments, demoFolder, desktopAllowed, dataDir, schedules, checks: mergeParts(checks.filter((c) => !c.removed).slice(-300)).reverse() });
    }
    if (request.method !== 'POST') return send(response, 404, { error: 'Not found.' });
    const body = await readBody(request);
    if (!body) return send(response, 400, { error: 'Bad request.' });

    if (route === '/app-check/api/run') {
      const names = (Array.isArray(body.laptops) ? body.laptops : []).map((n) => text(n, 80));
      const started = names.filter((n) => laptops.has(n) && !running(laptops.get(n)));
      // The same check as the schedules (Sales Tools 1.0.43+, which can run it); older laptops only test the apps.
      for (const n of started) laptops.get(n).command = atLeast(laptops.get(n).version, '1.0.43') ? 'check:test' : 'run';
      if (started.length) log('info', `${user.displayName} started a test on ${started.length === 1 ? started[0] : `${started.length} laptops`}`);
      return send(response, started.length ? 200 : 404, started.length ? { ok: true, started: started.length } : { error: 'Unknown laptop.' });
    }
    // { laptop }: a test not started yet is called off; a running one is stopped (laptops on Sales Tools 1.0.36+
    // stop after the app they are on, close it and send the results so far).
    if (route === '/app-check/api/cancel') {
      const l = laptops.get(text(body.laptop, 80));
      if (!l) return send(response, 404, { error: 'Unknown laptop.' });
      if (running(l)) {
        l.command = 'stop';
        l.current.stopping = true;
        log('info', `${user.displayName} stopped the app test on ${l.name}`);
      } else {
        l.command = null;
      }
      return send(response, 200, { ok: true, stopping: running(l) });
    }
    // { laptop, branch }: the admin sets the laptop's branch ('' goes back to the signed-in account's branch).
    if (route === '/app-check/api/branch') {
      const l = laptops.get(text(body.laptop, 80));
      if (!l) return send(response, 404, { error: 'Unknown laptop.' });
      l.assignedBranch = text(body.branch, 40).toUpperCase();
      laptopsDirty = true;
      saveLaptops();
      log('info', `${user.displayName} set the branch of ${l.name} to ${l.assignedBranch || "the signed-in account's"}`);
      return send(response, 200, { ok: true });
    }
    if (route === '/app-check/api/forget') {
      if (laptops.delete(text(body.laptop, 80))) {
        laptopsDirty = true;
        saveLaptops();
      }
      return send(response, 200, { ok: true });
    }
    if (route === '/app-check/api/targets') {
      const list = Array.isArray(body.targets) ? body.targets.slice(0, 40).map(cleanTarget) : [];
      if (!list.length || list.some((t) => !t)) return send(response, 400, { error: 'Every app needs a name and a keyword, and "Open a demo file" needs a file type or a specific file.' });
      if (new Set(list.map((t) => t.name.toLowerCase())).size !== list.length) return send(response, 400, { error: 'Two apps have the same name.' });
      targets = list;
      segmentCache.at = 0;
      demoFolder = text(body.demoFolder, 260).replace(/^["']+|["']+$/g, '');
      if (typeof body.desktopAllowed === "string") desktopAllowed = body.desktopAllowed.slice(0, 2000);
      saveSettings();
      log('info', `${user.displayName} changed the apps to test`);
      return send(response, 200, { ok: true, targets, demoFolder, desktopAllowed });
    }
    // { schedules: { daily, apps, 'daily-x', ..., idleMinutes } } from the Schedules tab.
    if (route === '/app-check/api/schedules') {
      schedules = cleanSchedules(body.schedules, schedules);
      saveSettings();
      const say = (id) => {
        const s = schedules[id];
        const label = `${kindOf(id) === 'daily' ? 'Daily check' : 'App tests'}${s.name ? ` "${s.name}"` : ''}`;
        if (!s.enabled) return `${label} off`;
        const sc = s.scope;
        const who = sc.mode === 'laptops' ? `${sc.laptops.length} laptop(s)`
          : [sc.branches.length ? `${sc.branches.length} branch(es)` : 'all branches', sc.segments.length && sc.segments.join('/'), sc.reco && (sc.reco === '*' ? 'Reco Table' : sc.reco)].filter(Boolean).join(', ');
        const what = (s.checks || []).map((c) => ({ banner: 'banner', desktop: 'desktop', reco: 'Reco table', apps: 'apps' }[c])).join('+');
        const when = s.timeMode === 'branch' ? `per branch (${Object.keys(s.branchTimes).length} set)` : `${s.start}-${s.end}`;
        return `${label} (${what}) ${when}${s.segmentGap ? `, segments ${s.segmentGap} min apart` : ''} on ${who}`;
      };
      log('info', `${user.displayName} changed the schedules: ${jobIds(schedules).map(say).join('; ')}`);
      return send(response, 200, { ok: true, schedules });
    }
    // { job, laptops }: run that check now on online laptops (for trying a schedule out).
    if (route === '/app-check/api/checknow') {
      const job = JOB_ID.test(String(body.job || '')) && schedules[body.job] ? body.job : '';
      const names = (Array.isArray(body.laptops) ? body.laptops : []).map((n) => text(n, 80));
      const started = job ? names.filter((n) => laptops.has(n) && !running(laptops.get(n))) : [];
      for (const n of started) laptops.get(n).command = `check:${job}`;
      if (started.length) log('info', `${user.displayName} ran the ${kindOf(job) === 'daily' ? 'daily check' : 'scheduled app tests'}${job && schedules[job].name ? ` "${schedules[job].name}"` : ''} now on ${started.length === 1 ? started[0] : `${started.length} laptops`}`);
      return send(response, started.length ? 200 : 404, started.length ? { ok: true, started: started.length } : { error: 'No laptop to run it on.' });
    }
    // { check: { laptop, time }, run: { laptop, time } }: Remove on a History row. The lines stay in the files marked
    // removed, so a removed scheduled check still counts as reported (the CSV does not list that day as Not checked)
    // but no longer shows on the page, in the CSV, on the Laptops tab or in Monitoring.
    if (route === '/app-check/api/remove') {
      const key = (x) => (x && typeof x === 'object' ? `${text(x.laptop, 80)}|${text(x.time, 40)}` : '');
      // check: one report, or checks: a Daily check's two parts (one History row).
      const keys = (list) => new Set(list.map(key).filter((k) => k && k !== '|'));
      const want = { [F.checks]: keys(Array.isArray(body.checks) ? body.checks.slice(0, 4) : [body.check]), [F.runs]: keys([body.run]) };
      let removed = 0;
      for (const [file, k] of Object.entries(want)) {
        if (!k.size) continue;
        const list = file === F.checks ? checks : history;
        for (const item of list) if (k.has(`${item.laptop}|${item.time}`) && !item.removed) { item.removed = true; removed++; }
        let changed = false;
        const lines = readLines(file).map((item) => {
          if (!k.has(`${item.laptop}|${item.time}`) || item.removed) return item;
          changed = true;
          return { ...item, removed: true, removedBy: user.displayName, removedAt: new Date().toISOString() };
        });
        if (changed) fs.writeFileSync(file, lines.map((item) => JSON.stringify(item)).join('\n') + '\n');
      }
      if (!removed) return send(response, 404, { error: 'Already removed.' });
      log('info', `${user.displayName} removed a History row (${text((body.check || (body.checks || [])[0] || body.run || {}).laptop, 80)})`);
      return send(response, 200, { ok: true });
    }
    if (route === '/app-check/api/clear') {
      for (const file of [F.runs, F.csv, F.checks]) fs.rmSync(file, { force: true });
      history = [];
      checks = [];
      for (const l of laptops.values()) l.current = null;
      log('warning', `${user.displayName} cleared the app test history`);
      return send(response, 200, { ok: true });
    }
    return send(response, 404, { error: 'Not found.' });
  }

  return {
    handleLaptop,
    handleAdmin,
    stop() {
      clearInterval(saveTimer);
      saveLaptops();
    }
  };
}

module.exports = { createAppCheck };
