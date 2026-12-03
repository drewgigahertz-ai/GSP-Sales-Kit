// Scheduled checks for App Tests (server/app-check.js): the "Daily check" (banner on screen and desktop, and the
// apps too when "Include app tests" is ticked) and "App tests" on their own schedule. Each schedule says on which
// days, between which times, and on which laptops (all, some branches, or some laptops). The laptops keep their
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
// "2026-11-25" in this computer's time zone.
const localDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const DEFAULTS = {
  daily: { enabled: false, days: [0, 1, 2, 3, 4, 5, 6], start: '12:00', end: '15:00', includeApps: false, scope: { mode: 'laptops', branches: [], laptops: [] } },
  apps: { enabled: false, days: [6], start: '13:00', end: '16:00', scope: { mode: 'laptops', branches: [], laptops: [] } }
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
  return {
    kind: job,
    // A name to tell schedules apart ("MEGA afternoon"); empty: the kind's label.
    name: text(base.name, 40),
    enabled,
    days,
    start,
    end,
    ...(job === 'daily' ? { includeApps: Boolean(base.includeApps) } : {}),
    scope: {
      mode: ['all', 'branches', 'laptops'].includes(scope.mode) ? scope.mode : 'laptops',
      branches: list(scope.branches, 100).map((b) => b.toUpperCase()),
      laptops: list(scope.laptops, 500)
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

// Is this laptop (its computer name and branch) one the schedule is for?
function inScope(schedule, name, branch) {
  const { mode, branches, laptops } = schedule.scope;
  if (mode === 'all') return true;
  if (mode === 'branches') return Boolean(branch) && branches.includes(String(branch).toUpperCase());
  return laptops.includes(name);
}

// What a laptop gets on its check-in: its jobs ({ id, days, start, end, checks: ['banner', 'desktop', 'apps'] }) and
// how long it must be idle before apps are tested.
function scheduleFor(schedules, name, branch) {
  const jobs = [];
  for (const id of jobIds(schedules)) {
    const s = schedules[id];
    if (!s.enabled || !s.days.length || !inScope(s, name, branch)) continue;
    const checks = kindOf(id) === 'daily' ? ['banner', 'desktop', ...(s.includeApps ? ['apps'] : [])] : ['apps'];
    jobs.push({ id, days: s.days, start: s.start, end: s.end, checks });
  }
  return { idleMinutes: schedules.idleMinutes, jobs };
}

// Today's state of each scheduled job on a laptop, for the page: { daily: {...}, apps: {...} } with status
// 'done' | 'interrupted' | 'missed' | 'waiting' | 'running' | 'nocheck' (window over, no report) | 'off' (not today).
function todayFor(schedules, laptop, checks, now = new Date()) {
  const date = localDate(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const out = {};
  for (const id of jobIds(schedules)) {
    const s = schedules[id];
    if (!s.enabled || !inScope(s, laptop.name, laptop.branch)) continue;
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

function csvRows({ checks, runs, schedules, laptops, from, to, branch, type, result = '', segmentFor = () => '' }) {
  const inRange = (date) => (!from || date >= from) && (!to || date <= to);
  const wanted = (job, br) => (!type || type === kindOf(job)) && (!branch || br === branch);
  const header = ['Date', 'Time', 'Check', 'Started by', 'Branch', 'Laptop SKU', 'Laptop', 'Computer name', 'Status', 'Reason', 'Banner', 'Banner on screen', 'Desktop', 'Reco table', 'Desktop: not allowed', 'Desktop: missing', 'Wi-Fi', 'Apps passed', 'Test result'];
  const rows = []; // { base, apps: [{ target, status, ms, detail }], note }
  const view = checkView(checks);
  for (const saved of checks) {
    // Removed on the History tab: not listed (but still counts as reported for the Not checked rows below).
    if (saved.removed || !inRange(saved.date) || !wanted(saved.job, saved.branch)) continue;
    const c = view(saved);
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
      // Today counts only once the window is over.
      if (date === today) { const now = new Date(); if (now.getHours() * 60 + now.getMinutes() < minutesOf(s.end)) continue; }
      for (const l of laptops) {
        if (!inScope(s, l.name, l.branch) || (branch && l.branch !== branch)) continue;
        if (checks.some((c) => c.laptop === l.name && c.job === id && c.date === date && c.trigger !== 'now')) continue;
        rows.push({ ts: day.getTime(), apps: [], note: '', base: [date, '', JOB_LABEL[kindOf(id)], 'Schedule', l.branch, l.sku || '', [l.make, l.model].filter(Boolean).join(' '), l.name, 'Not checked', 'No report: Sales Tools was closed or the laptop was off', '', '', '', '', '', '', ''] });
      }
    }
  }
  // A column per app, in the order they were first tested: Pass or Fail. Empty: that app was not tested in that check.
  const appNames = [...new Set(rows.flatMap((r) => r.apps.map((a) => a.target)).filter(Boolean))];
  const cell = (a) => (a ? (a.status === 'ok' ? 'Pass' : 'Fail') : '');
  // Test result: Pass when every app passed, Fail otherwise (PASS / CHECK on the History tab; only checks with app tests).
  const resultOf = (r) => (r.apps.length ? (r.apps.every((a) => a.status === 'ok') ? 'Pass' : 'Fail') : '');
  const want = { PASS: 'Pass', CHECK: 'Fail' }[result];
  if (want) rows.splice(0, rows.length, ...rows.filter((r) => resultOf(r) === want));
  rows.sort((a, b) => `${a.base[0]} ${a.base[4]} ${a.base[7]}`.localeCompare(`${b.base[0]} ${b.base[4]} ${b.base[7]}`) || a.ts - b.ts);
  // Left out of the file (still used above for sorting): Check, Started by, Laptop, Computer name and the desktop's
  // not allowed / missing lists, Reason and Wi-Fi.
  const DROP = new Set(['Check', 'Started by', 'Laptop', 'Computer name', 'Desktop: not allowed', 'Desktop: missing', 'Reason', 'Wi-Fi']);
  const keep = header.slice(0, -2).map((h, i) => (DROP.has(h) ? -1 : i)).filter((i) => i >= 0); // the last two are added below
  // Segment (from the laptop's SKU in the database) right after Laptop SKU.
  const skuAt = keep.indexOf(header.indexOf('Laptop SKU')) + 1;
  const withSegment = (cells, segment) => [...cells.slice(0, skuAt), segment, ...cells.slice(skuAt)];
  const segments = new Map();
  const segmentOf = (sku) => { if (!sku) return ''; if (!segments.has(sku)) { let v = ''; try { v = segmentFor(sku) || ''; } catch {} segments.set(sku, v); } return segments.get(sku); };
  const out = rows.map((r) => {
    const passed = r.apps.filter((a) => a.status === 'ok').length;
    return [...withSegment(keep.map((i) => r.base[i]), segmentOf(r.base[header.indexOf('Laptop SKU')])), r.apps.length ? `${passed} of ${r.apps.length}` : '', resultOf(r), ...appNames.map((name) => cell(r.apps.find((a) => a.target === name)))];
  });
  return [[...withSegment(keep.map((i) => header[i]), 'Segment'), ...header.slice(-2), ...appNames], ...out];
}

module.exports = { JOBS, JOB_ID, kindOf, jobIds, checkView, cleanSchedules, scheduleFor, todayFor, csvRows, localDate, inScope };
