// Scheduled checks for App Tests (server/app-check.js): the "Daily check" (banner on screen and desktop, and the
// apps too when "Include app tests" is ticked) and "App tests" on their own schedule. Each schedule says on which
// days, between which times, and on which laptops: rules (branches, segments, Reco Table; server 1.0.81) with laptops
// added or skipped by hand, or laptops picked one by one. The times are the same for all, or per branch (each branch
// its own time, or skipped), and the segments of a branch can start some minutes apart. The laptops keep their
// schedule and run it themselves (electron/app-check.js): they turn Wi-Fi on for the check and off again after it
// when it was off before, and only test apps while nobody uses the laptop.
// Every check a laptop reports is one line of checks.jsonl; the CSV export is made from it (and from the manual
// tests in runs.jsonl).

const JOBS = ['daily', 'apps'];
// Several schedules of each kind (server 1.0.78): ids 'daily', 'apps' (the first ones) and 'daily-<x>', 'apps-<x>'
// added on the Schedules tab, each with its own days, times and laptops. The kind comes from the id, so checks of a
// schedule deleted since still count as a Daily check or App tests. Sales Tools runs whatever ids it is sent.
const JOB_ID = /^(daily|apps)(-[a-z0-9]{1,12})?$/;
const kindOf = (id) => (String(id || '').startsWith('apps') ? 'apps' : 'daily');
const jobIds = (schedules) => Object.keys(schedules || {}).filter((k) => JOB_ID.test(k) && schedules[k] && typeof schedules[k] === 'object');
const MAX_SCHEDULES = 20;
const JOB_LABEL = { daily: 'Daily check', apps: 'App tests', manual: 'Manual app test' };
const DAY_MS = 24 * 60 * 60 * 1000;

const text = (value, max = 60) => String(value ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);
const time = (value, fallback) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value)) ? String(value) : fallback);
const minutesOf = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const SEGMENT_GAPS = [0, 5, 10, 15, 20, 30, 45, 60];
// The checks a schedule can run (server 1.0.83: chosen per schedule). Sales Tools runs banner and desktop (and sends
// its screen and desktop), then the apps; the Reco table is worked out on the server from the screens of the branch.
const CHECKS = ['banner', 'desktop', 'reco', 'apps'];
// Before 1.0.83: a Daily check was banner, desktop and Reco table (and the apps with "Include app tests"); App tests
// only the apps.
const defaultChecks = (job, includeApps) => (job === 'daily' ? ['banner', 'desktop', 'reco', ...(includeApps ? ['apps'] : [])] : ['apps']);
// "2026-11-25" in this computer's time zone.
const localDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const DEFAULTS = {
  daily: { enabled: false, days: [0, 1, 2, 3, 4, 5, 6], start: '12:00', end: '15:00', includeApps: false, scope: { mode: 'rules', branches: [], laptops: [] } },
  apps: { enabled: false, days: [6], start: '13:00', end: '16:00', scope: { mode: 'rules', branches: [], laptops: [] } }
};

// A schedule as saved: days 0 (Sunday) to 6, start before end, and who it is for.
function cleanSchedule(id, value, before = {}) {
  const job = kindOf(id);
  const base = { ...DEFAULTS[job], ...(value && typeof value === 'object' ? value : {}) };
  const days = [...new Set((Array.isArray(base.days) ? base.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  let start = time(base.start, DEFAULTS[job].start);
  let end = time(base.end, DEFAULTS[job].end);
  if (minutesOf(end) <= minutesOf(start)) end = DEFAULTS[job].end > start ? DEFAULTS[job].end : '23:59';
  const scope = base.scope && typeof base.scope === 'object' ? base.scope : {};
  const list = (items, max) => [...new Set((Array.isArray(items) ? items : []).map((x) => text(x, 80)).filter(Boolean))].slice(0, max);
  const enabled = Boolean(base.enabled);
  // Per branch: { BRANCH: { start, end } } or { BRANCH: { skip: true } }; a branch not listed uses start and end.
  const branchTimes = {};
  const given = base.branchTimes && typeof base.branchTimes === 'object' ? base.branchTimes : {};
  for (const [b, t] of Object.entries(given).slice(0, 300)) {
    const key = text(b, 40).toUpperCase();
    if (!key || !t || typeof t !== 'object') continue;
    if (t.skip) { branchTimes[key] = { skip: true }; continue; }
    const from = time(t.start, ''), until = time(t.end, '');
    if (from && until && minutesOf(until) > minutesOf(from)) branchTimes[key] = { start: from, end: until };
  }
  const chosen = Array.isArray(base.checks) ? CHECKS.filter((c) => base.checks.includes(c)) : [];
  const checks = chosen.length ? chosen : defaultChecks(job, Boolean(base.includeApps));
  // Before 1.0.81: 'all' and 'branches' (now rules: every branch, or those branches).
  const mode = scope.mode === 'laptops' ? 'laptops' : 'rules';
  return {
    kind: job,
    // A name to tell schedules apart ("MEGA afternoon"); empty: the kind's label.
    name: text(base.name, 40),
    enabled,
    days,
    start,
    end,
    checks,
    // Kept for pages before 1.0.83.
    ...(job === 'daily' ? { includeApps: checks.includes('apps') } : {}),
    timeMode: base.timeMode === 'branch' ? 'branch' : 'same',
    branchTimes,
    // Minutes between the segments of a branch (0: all at the same time), in the order of segmentsOf.
    segmentGap: SEGMENT_GAPS.includes(Number(base.segmentGap)) ? Number(base.segmentGap) : 0,
    scope: {
      mode,
      // Rules (empty: any): branches, segments, and the Reco Table ('' any laptop, '*' on its branch's Reco Table,
      // else a target market). add / skip: laptops added or left out by hand.
      branches: scope.mode === 'all' ? [] : list(scope.branches, 300).map((b) => b.toUpperCase()),
      segments: list(scope.segments, 20),
      reco: text(scope.reco, 60),
      // Picked laptops (mode 'laptops').
      laptops: list(scope.laptops, 2000),
      add: list(scope.add, 500),
      skip: list(scope.skip, 500)
    },
    // Since when it is on: days before that are not "Not checked".
    enabledAt: enabled ? (before && before.enabled && before.enabledAt ? before.enabledAt : new Date().toISOString()) : null
  };
}

function cleanSchedules(value, before = {}) {
  const out = {};
  // The schedules sent (in their order), or the two first ones when there are none (a new server, or every
  // schedule deleted).
  const ids = jobIds(value).slice(0, MAX_SCHEDULES);
  for (const id of ids.length ? ids : JOBS) out[id] = cleanSchedule(id, value && value[id], before && before[id]);
  const idle = Math.round(Number(value && value.idleMinutes));
  out.idleMinutes = Number.isFinite(idle) && idle >= 1 && idle <= 60 ? idle : 5;
  return out;
}

const same = (a, b) => String(a || '').toUpperCase() === String(b || '').toUpperCase();
// Does the laptop match the schedule's rules? laptop: { name, branch, segment, reco: [{ market, tier }] }.
function matchesRules(scope, laptop) {
  if (scope.branches.length && !scope.branches.some((b) => same(b, laptop.branch))) return false;
  if (scope.segments.length && !scope.segments.some((s) => same(s, laptop.segment))) return false;
  if (scope.reco) {
    const reco = laptop.reco || [];
    if (!reco.some((r) => scope.reco === '*' || r.market === scope.reco)) return false;
  }
  return true;
}
// Is this laptop one the schedule is for (its rules with the laptops added or skipped, or the picked laptops)?
function inScope(schedule, laptop) {
  const sc = schedule.scope;
  if (sc.mode === 'laptops') return sc.laptops.includes(laptop.name);
  if (sc.skip.includes(laptop.name)) return false;
  return sc.add.includes(laptop.name) || matchesRules(sc, laptop);
}
// The segments of a schedule in staggering order: its chosen segments, else all of them (segments: every segment,
// sorted).
function segmentsOf(schedule, segments = []) {
  const chosen = schedule.scope.segments || [];
  return chosen.length ? segments.filter((s) => chosen.some((c) => same(c, s))) : segments;
}
// The laptop's time window for this schedule: { start, end }, or null when its branch is skipped. Per branch, its
// branch's time (a branch not set uses the schedule's); then its segment's place times segmentGap later (kept
// within the day).
function windowFor(schedule, laptop, segments = []) {
  let { start, end } = schedule;
  if (schedule.timeMode === 'branch') {
    const t = (schedule.branchTimes || {})[String(laptop.branch || '').toUpperCase()];
    if (t && t.skip) return null;
    if (t) ({ start, end } = t);
  }
  if (schedule.segmentGap) {
    const place = Math.max(0, segmentsOf(schedule, segments).findIndex((s) => same(s, laptop.segment)));
    const shift = place * schedule.segmentGap;
    const until = Math.min(1439, minutesOf(end) + shift);
    const from = Math.min(until - 1, minutesOf(start) + shift);
    start = hhmm(from);
    end = hhmm(until);
  }
  return { start, end };
}

// What a laptop gets on its check-in: its jobs ({ id, days, start, end, checks: ['banner', 'desktop', 'apps'] }, start
// and end its own window) and how long it must be idle before apps are tested. laptop: as inScope; segments: every
// segment, sorted (for the segment staggering).
function scheduleFor(schedules, laptop, segments = []) {
  const jobs = [];
  for (const id of jobIds(schedules)) {
    const s = schedules[id];
    if (!s.enabled || !s.days.length || !inScope(s, laptop)) continue;
    const w = windowFor(s, laptop, segments);
    if (!w) continue;
    const checks = s.checks || defaultChecks(kindOf(id), s.includeApps);
    jobs.push({ id, days: s.days, start: w.start, end: w.end, checks });
  }
  return { idleMinutes: schedules.idleMinutes, jobs };
}

// Today's state of each scheduled job on a laptop, for the page: { daily: {...}, apps: {...} } with status
// 'done' | 'interrupted' | 'missed' | 'waiting' | 'running' | 'nocheck' (window over, no report) | 'off' (not today).
function todayFor(schedules, laptop, checks, now = new Date(), segments = []) {
  const date = localDate(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const out = {};
  for (const id of jobIds(schedules)) {
    const sched = schedules[id];
    if (!sched.enabled || !inScope(sched, laptop)) continue;
    const w = windowFor(sched, laptop, segments);
    if (!w) continue;
    const s = { ...sched, ...w };
    if (!s.days.includes(now.getDay())) { out[id] = { status: 'off' }; continue; }
    // Only the reports of today's current window: a window changed during the day starts over.
    const window = `${s.start}-${s.end}`;
    const mine = checks.filter((c) => c.laptop === laptop.name && c.job === id && c.date === date && c.trigger !== 'now' && c.window === window);
    const last = mine[mine.length - 1];
    if (last) { out[id] = { status: last.status, time: last.time, reason: last.reason || last.appsNote }; continue; }
    if (minutes < minutesOf(s.start)) out[id] = { status: 'waiting', from: s.start, to: s.end };
    else if (minutes < minutesOf(s.end)) out[id] = { status: 'running', from: s.start, to: s.end };
    else out[id] = { status: 'nocheck', reason: 'No report: Sales Tools was closed or the laptop was off' };
  }
  return out;
}

// How a saved check reads on the History tab and in the CSV: the app tests part of a Daily check ('apps', sent after
// the banner and desktop part) carries no screen, so it has no banner, desktop or Reco table result (checks saved
// before server 1.0.79 got "No banner on screen" and a Reco table score there). Returns view(check).
function checkView() {
  return (c) => (c.part === 'apps' ? { ...c, banner: undefined, desktop: undefined, reco: undefined } : c);
}

// The two parts of one Daily check (the banner and desktop part, then its app tests part, reported one after the
// other for the same schedule, time window, day and laptop) as one row: the first part's banner, desktop, Reco table
// and Wi-Fi with the second part's app results. The status is the app tests part's when it did not finish. A merged
// row has parts: [{ laptop, time }, ...] (both reports, to remove them together). Checks are shown through checkView.
function mergeParts(list) {
  const view = checkView();
  const at = (c) => Date.parse(c.time) || 0;
  const out = [];
  for (const c of [...list].sort((a, b) => at(a) - at(b)).map(view)) {
    if (c.part === 'apps') {
      let pair = -1;
      out.forEach((b, i) => {
        if (b.part === 'basic' && b.laptop === c.laptop && b.job === c.job && b.date === c.date && b.window === c.window
          && b.trigger === c.trigger && at(c) >= at(b) && at(c) - at(b) < 3 * 3600 * 1000) pair = i;
      });
      if (pair >= 0) {
        const b = out[pair];
        const unfinished = c.status !== 'done';
        out[pair] = { ...b, part: 'both', apps: c.apps, appsNote: c.appsNote,
          status: unfinished ? c.status : b.status,
          reason: unfinished ? [c.reason && `App tests: ${c.reason}`, b.reason].filter(Boolean).join('; ') || undefined : b.reason,
          wifi: b.wifi || c.wifi, parts: [{ laptop: b.laptop, time: b.time }, { laptop: c.laptop, time: c.time }] };
        continue;
      }
    }
    out.push(c);
  }
  return out;
}

const STATUS_LABEL = { done: 'Done', interrupted: 'Stopped: laptop used', missed: 'Not checked', nocheck: 'Not checked' };

// The CSV rows for checks and manual tests between from and to ("YYYY-MM-DD", both included): one row per check or
// test, with a column per app (its result) after the banner and desktop. The History tab's download and the Schedules
// tab's export are both this file. filter: { branch, type: '' | 'daily' | 'apps' | 'manual', result: '' | 'PASS' | 'CHECK' }
// (result: only checks with app tests, every app passed or not).
// Desktop in the CSV: Pass when only allowed apps are on it and every app to test has its shortcut, Fail otherwise; the
// score is the apps to test with a shortcut out of those its segment needs (checks from server 1.0.71 on save that
// number; older ones show Pass or Fail only).
function desktopCell(d) {
  if (!d) return '';
  if (d.status !== 'ok' && d.status !== 'check') return 'Fail';
  const label = d.status === 'ok' ? 'Pass' : 'Fail';
  return typeof d.need === 'number' && d.need > 0 ? `${label} (${d.need - (d.missing || []).length}/${d.need})` : label;
}

// Reco table in the CSV: Pass when every Reco Table slot of the branch was on a banner, Fail otherwise, with the score.
function recoCell(r) {
  return r && r.total ? `${r.status === 'ok' ? 'Pass' : 'Fail'} (${r.shown}/${r.total})` : '';
}

function csvRows({ checks, runs, schedules, laptops, from, to, branch, type, result = '', segmentFor = () => '', segments = [] }) {
  const inRange = (date) => (!from || date >= from) && (!to || date <= to);
  const wanted = (job, br) => (!type || type === kindOf(job)) && (!branch || br === branch);
  const header = ['Date', 'Time', 'Check', 'Started by', 'Branch', 'Laptop SKU', 'Laptop', 'Computer name', 'Status', 'Reason', 'Banner', 'Banner on screen', 'Desktop', 'Reco table', 'Desktop: not allowed', 'Desktop: missing', 'Wi-Fi', 'Apps passed', 'Test result'];
  const rows = []; // { base, apps: [{ target, status, ms, detail }], note }
  // Removed on the History tab: not listed (but still counts as reported for the Not checked rows below). A Daily
  // check's two parts are one row (mergeParts).
  for (const c of mergeParts(checks.filter((s) => !s.removed && inRange(s.date) && wanted(s.job, s.branch)))) {
    const t = new Date(c.time);
    rows.push({ ts: t.getTime(), apps: c.apps || [], note: c.appsNote || '', base: [c.date, t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), JOB_LABEL[kindOf(c.job)], c.trigger === 'now' ? 'Run now (App Tests page)' : 'Schedule',
      c.branch, c.sku || '', [c.make, c.model].filter(Boolean).join(' '), c.laptop, STATUS_LABEL[c.status] || c.status, c.reason || '',
      c.banner ? (c.banner.status === 'match' ? 'Pass' : c.banner.status === 'none' ? '' : 'Fail') : '', c.banner ? c.banner.item || '' : '',
      desktopCell(c.desktop), recoCell(c.reco),
      c.desktop ? (c.desktop.extra || []).join(', ') : '', c.desktop ? (c.desktop.missing || []).join(', ') : '', c.wifi || ''] });
  }
  // Manual tests (Run test on the Laptops tab); scheduled ones are in the checks above.
  if (!type || type === 'manual') {
    for (const run of runs) {
      if (run.job || run.removed) continue;
      const t = new Date(run.startedAt || run.time);
      const date = localDate(t);
      if (!inRange(date) || (branch && run.branch !== branch)) continue;
      rows.push({ ts: t.getTime(), apps: run.results || [], note: '', base: [date, t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), JOB_LABEL.manual, 'Run test (App Tests page)', run.branch, run.sku || '', [run.make, run.model].filter(Boolean).join(' '), run.laptop,
        run.stoppedOnLaptop ? 'Stopped on the laptop' : run.stoppedByAdmin ? 'Cancelled' : 'Done', '', '', '', '', '', '', '', ''] });
    }
  }
  // Scheduled checks with no report at all: each day in the range the schedule was on, for the laptops it is for now.
  const today = localDate();
  for (const id of jobIds(schedules)) {
    const s = schedules[id];
    if (!s.enabledAt || (type && type !== kindOf(id))) continue;
    const first = localDate(new Date(s.enabledAt));
    const start = new Date(`${from && from > first ? from : first}T00:00:00`);
    const last = to && to < today ? to : today;
    for (let day = start; localDate(day) <= last; day = new Date(day.getTime() + DAY_MS + 3600 * 1000)) {
      day.setHours(0, 0, 0, 0);
      const date = localDate(day);
      if (!s.days.includes(day.getDay())) continue;
      for (const l of laptops) {
        if (!inScope(s, l) || (branch && l.branch !== branch)) continue;
        const w = windowFor(s, l, segments);
        if (!w) continue;
        // Today counts only once the laptop's window is over.
        if (date === today) { const now = new Date(); if (now.getHours() * 60 + now.getMinutes() < minutesOf(w.end)) continue; }
        if (checks.some((c) => c.laptop === l.name && c.job === id && c.date === date && c.trigger !== 'now')) continue;
        rows.push({ ts: day.getTime(), apps: [], note: '', base: [date, '', JOB_LABEL[kindOf(id)], 'Schedule', l.branch, l.sku || '', [l.make, l.model].filter(Boolean).join(' '), l.name, 'Not checked', 'No report: Sales Tools was closed or the laptop was off', '', '', '', '', '', '', ''] });
      }
    }
  }
  // Only laptops with a schedule (what scheduleFor sends it: a schedule that is on, with days, covers it and its
  // branch is not skipped there). Every other laptop's rows (its manual tests and Run now checks too) are left out.
  const scheduled = new Set(laptops.filter((l) => scheduleFor(schedules, l, segments).jobs.length).map((l) => l.name));
  rows.splice(0, rows.length, ...rows.filter((r) => scheduled.has(r.base[7])));
  // A column per app, in the order they were first tested: Pass or Fail. Empty: that app was not tested in that check.
  const appNames = [...new Set(rows.flatMap((r) => r.apps.map((a) => a.target)).filter(Boolean))];
  const cell = (a) => (a ? (a.status === 'ok' ? 'Pass' : 'Fail') : '');
  // Test result: Pass when every app passed, Fail otherwise (PASS / CHECK on the History tab; only checks with app tests).
  const resultOf = (r) => (r.apps.length ? (r.apps.every((a) => a.status === 'ok') ? 'Pass' : 'Fail') : '');
  const want = { PASS: 'Pass', CHECK: 'Fail' }[result];
  if (want) rows.splice(0, rows.length, ...rows.filter((r) => resultOf(r) === want));
  // Grouped by branch (a laptop with no branch last), then by date, laptop and time.
  const branchOrder = (r) => (r.base[4] ? `0${r.base[4]}` : '1');
  rows.sort((a, b) => branchOrder(a).localeCompare(branchOrder(b)) || a.base[0].localeCompare(b.base[0])
    || String(a.base[7] || '').localeCompare(String(b.base[7] || '')) || a.ts - b.ts);
  // Left out of the file (still used above for sorting): Check, Started by, Laptop, Computer name and the desktop's
  // not allowed / missing lists, Reason and Wi-Fi.
  const DROP = new Set(['Check', 'Started by', 'Laptop', 'Computer name', 'Desktop: not allowed', 'Desktop: missing', 'Reason', 'Wi-Fi']);
  const keep = header.slice(0, -2).map((h, i) => (DROP.has(h) ? -1 : i)).filter((i) => i >= 0); // the last two are added below
  // Segment (from the laptop's SKU in the database) right after Laptop SKU.
  const skuAt = keep.indexOf(header.indexOf('Laptop SKU')) + 1;
  // Target market after it: where the laptop's SKU is on its branch's Reco Table (AAA Gamers, Entry-level, ...; several
  // joined by ", "), empty when it is not on it.
  const withSegment = (cells, segment, market) => [...cells.slice(0, skuAt), segment, market, ...cells.slice(skuAt)];
  const byName = new Map(laptops.map((l) => [l.name, l]));
  const marketOf = (name) => { const l = byName.get(name); let reco = []; try { reco = (l && l.reco) || []; } catch {} return [...new Set(reco.map((x) => x.market).filter(Boolean))].join(', '); };
  const segmentCache = new Map();
  const segmentOf = (sku) => { if (!sku) return ''; if (!segmentCache.has(sku)) { let v = ''; try { v = segmentFor(sku) || ''; } catch {} segmentCache.set(sku, v); } return segmentCache.get(sku); };
  const out = rows.map((r) => {
    const passed = r.apps.filter((a) => a.status === 'ok').length;
    return [...withSegment(keep.map((i) => r.base[i]), segmentOf(r.base[header.indexOf('Laptop SKU')]), marketOf(r.base[7])), r.apps.length ? `${passed} of ${r.apps.length}` : '', resultOf(r), ...appNames.map((name) => cell(r.apps.find((a) => a.target === name)))];
  });
  const table = [[...withSegment(keep.map((i) => header[i]), 'Segment', 'Target market'), ...header.slice(-2), ...appNames], ...out];
  // All branches: a summary under the rows (two blank rows apart, so Excel's filter stops before it), one row per
  // branch and a Total: laptops, checks by status, and Pass / Fail for the banner, desktop, Reco table and app tests.
  if (branch || !rows.length) return table;
  const width = table[0].length;
  const pad = (cells) => [...cells, ...Array(Math.max(0, width - cells.length)).fill('')];
  const tally = () => ({ laptops: new Set(), checks: 0, done: 0, stopped: 0, missed: 0, bannerPass: 0, bannerFail: 0, deskPass: 0, deskFail: 0, recoPass: 0, recoFail: 0, appsPass: 0, appsFail: 0 });
  const add = (t, r) => {
    const [, , , , , , , laptop, status, , banner, , desktop, reco] = r.base;
    t.laptops.add(laptop); t.checks += 1;
    if (status === 'Not checked') t.missed += 1; else if (/^(Stopped|Cancelled)/.test(status)) t.stopped += 1; else t.done += 1;
    if (banner === 'Pass') t.bannerPass += 1; else if (banner === 'Fail') t.bannerFail += 1;
    if (/^Pass/.test(desktop)) t.deskPass += 1; else if (/^Fail/.test(desktop)) t.deskFail += 1;
    if (/^Pass/.test(reco)) t.recoPass += 1; else if (/^Fail/.test(reco)) t.recoFail += 1;
    const res = resultOf(r);
    if (res === 'Pass') t.appsPass += 1; else if (res === 'Fail') t.appsFail += 1;
  };
  const byBranch = new Map(), total = tally();
  for (const r of rows) {
    const br = r.base[4] || 'Branch unknown';
    if (!byBranch.has(br)) byBranch.set(br, tally());
    add(byBranch.get(br), r); add(total, r);
  }
  const rate = (pass, fail) => (pass + fail ? `${Math.round(pass * 100 / (pass + fail))}%` : '');
  const line = (name, t) => [name, t.laptops.size, t.checks, t.done, t.stopped, t.missed, rate(t.done, t.stopped + t.missed),
    t.bannerPass, t.bannerFail, t.deskPass, t.deskFail, t.recoPass, t.recoFail, t.appsPass, t.appsFail, rate(t.appsPass, t.appsFail)];
  return [...table, pad([]), pad([]), pad([`Summary, all branches${from || to ? ` (${from || '…'} to ${to || '…'})` : ''}`]),
    pad(['Branch', 'Laptops', 'Checks', 'Done', 'Stopped', 'Not checked', 'Checked', 'Banner Pass', 'Banner Fail', 'Desktop Pass', 'Desktop Fail', 'Reco table Pass', 'Reco table Fail', 'App tests Pass', 'App tests Fail', 'App tests passed']),
    ...[...byBranch].map(([name, t]) => pad(line(name, t))), pad(line('Total', total))];
}

module.exports = { CHECKS, defaultChecks, JOBS, JOB_ID, kindOf, jobIds, checkView, mergeParts, windowFor, segmentsOf, matchesRules, cleanSchedules, scheduleFor, todayFor, csvRows, localDate, inScope };
