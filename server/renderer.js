const api = window.salesKitServer;
const $ = (id) => document.getElementById(id);
const LOG_ICONS = {
  success: 'bi-check-circle-fill',
  error: 'bi-x-circle-fill',
  warning: 'bi-exclamation-triangle-fill',
  request: 'bi-arrow-left-right',
  info: 'bi-info-circle-fill'
};

let state = null;
let settingsDirty = false;

function formatTime(iso, withDate = false) {
  if (!iso) return '—';
  const date = new Date(iso);
  return withDate
    ? date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function timeAgo(iso) {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} h ago` : formatTime(iso, true);
}

let toastTimer;
function toast(message, isError = false) {
  const element = $('toast');
  element.textContent = message;
  element.classList.toggle('is-error', isError);
  element.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('show'), 2600);
}

// Runs a dashboard action, showing errors from the server as a toast.
async function run(button, action, successMessage) {
  if (button) button.disabled = true;
  try {
    const result = await action();
    if (successMessage) toast(successMessage);
    return result;
  } catch (error) {
    toast(String(error.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), true);
    return null;
  } finally {
    if (button) button.disabled = false;
  }
}

function renderStatus() {
  const pill = $('statusPill');
  pill.classList.toggle('is-running', state.running);
  pill.classList.toggle('is-error', !state.running && Boolean(state.apiError));
  $('statusText').textContent = state.running ? `Running · port ${state.port}` : state.apiError ? 'Not sharing data' : 'Starting…';
  $('apiError').hidden = !state.apiError;
  $('apiErrorText').textContent = state.apiError;
  $('appVersion').textContent = `v${state.version}`;
}

function renderConnection() {
  const list = $('addressList');
  list.replaceChildren();
  if (!state.addresses.length) {
    list.innerHTML = '<div class="empty">No network connection found.</div>';
  }
  state.addresses.forEach((address) => {
    const row = document.createElement('div');
    row.className = 'copy-row';
    const code = document.createElement('code');
    code.textContent = address;
    const copy = document.createElement('button');
    copy.className = 'btn btn-sm btn-light btn-icon';
    copy.innerHTML = '<i class="bi bi-clipboard"></i> Copy';
    copy.addEventListener('click', () => run(copy, () => api.copyText(address), 'Address copied'));
    const config = document.createElement('button');
    config.className = 'btn btn-sm btn-light btn-icon';
    config.title = 'Copy client config for this address';
    config.innerHTML = '<i class="bi bi-clipboard-plus"></i>';
    config.addEventListener('click', () => run(config, () => api.copyClientConfig(address), 'Client config copied'));
    row.append(code, copy, config);
    list.appendChild(row);
  });
  $('tokenPreview').textContent = state.tokenPreview;
}

function renderSync() {
  const box = $('syncStatus');
  const last = state.lastSync;
  box.classList.remove('is-ok', 'is-error');
  if (state.syncing) {
    $('syncIcon').className = 'bi bi-arrow-repeat';
    $('syncHeadline').textContent = 'Syncing from Google Sheets…';
    $('syncDetail').textContent = last ? `Last sync ${timeAgo(last.at)}` : 'First sync';
  } else if (!last) {
    $('syncIcon').className = 'bi bi-clock-history';
    $('syncHeadline').textContent = 'No sync yet';
    $('syncDetail').textContent = state.serviceAccountPath ? 'Press “Sync now” to load the sheets.' : 'Choose the Google key in Settings first.';
  } else if (last.ok) {
    box.classList.add('is-ok');
    $('syncIcon').className = 'bi bi-check2-circle';
    $('syncHeadline').textContent = last.changed
      ? `Updated ${last.updatedCount} rows${last.deletedCount ? `, removed ${last.deletedCount}` : ''}`
      : 'Up to date — no changes';
    $('syncDetail').textContent = `${timeAgo(last.at)} · ${formatTime(last.at, true)} · took ${(last.durationMs / 1000).toFixed(1)} s`;
  } else {
    box.classList.add('is-error');
    $('syncIcon').className = 'bi bi-exclamation-triangle';
    $('syncHeadline').textContent = 'Last sync failed';
    $('syncDetail').textContent = `${last.error} · ${timeAgo(last.at)}`;
  }

  $('syncNow').disabled = state.syncing;
  $('syncNow').innerHTML = state.syncing
    ? '<span class="spinner-border spinner-border-sm me-1"></span> Syncing…'
    : '<i class="bi bi-arrow-clockwise"></i> Sync now';
  $('nextSync').textContent = state.nextSyncAt && !state.syncing
    ? `Next automatic sync at ${formatTime(state.nextSyncAt)} (every ${state.syncIntervalMinutes} min)`
    : '';
  renderProgress(state.syncing ? state.syncProgress : null);
}

function renderProgress(progress) {
  const visible = Boolean(state && state.syncing);
  $('syncProgressWrap').hidden = !visible;
  $('syncProgressText').hidden = !visible;
  if (!visible) return;
  let percent = 5;
  let text = 'Connecting to Google Sheets…';
  if (progress && progress.phase === 'sheets' && progress.total) {
    percent = Math.max(5, Math.round((progress.completed / progress.total) * 90));
    text = `Read ${progress.completed} of ${progress.total} sheets${progress.sheet ? ` · ${progress.sheet}` : ''}`;
  } else if (progress && progress.phase === 'sqlite') {
    percent = 95;
    text = progress.message;
  }
  $('syncProgressBar').style.width = `${percent}%`;
  $('syncProgressText').textContent = text;
}

// "Stock Status - 20261120.csv · stock as of Nov 20, 2026 · saved 11:00 PM · 431 laptops with stock", or why it was
// not read.
function renderInventory() {
  const box = $('inventoryStatus');
  const info = state.inventory;
  const day = (iso) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');
  box.className = 'inventory-status';
  if (state.stockSource === 'laptopdb') {
    box.textContent = 'Not used: branch stock comes from LAPTOP DB.';
  } else if (!state.inventoryFolder) {
    box.textContent = 'Off: branch stock comes from LAPTOP DB.';
  } else if (!info) {
    box.textContent = 'Read at the next sync.';
  } else if (info.ok) {
    box.classList.add('ok');
    const saved = info.modified ? ` · saved ${new Date(info.modified).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : '';
    box.textContent = `${info.file} · stock as of ${day(info.asOf)}${saved} · ${info.laptops} laptops with stock · ${info.branches.length} branches`;
  } else {
    box.classList.add('problem');
    box.textContent = `Not read: ${info.error}.${info.lastFile ? ` Still using ${info.lastFile} (stock as of ${day(info.lastAsOf)}).` : ''}`;
  }
}

function renderSettings() {
  renderInventory();
  const keyPath = $('keyPath');
  keyPath.textContent = state.serviceAccountPath || 'No key file chosen';
  keyPath.title = state.serviceAccountPath || '';
  keyPath.classList.toggle('key-missing', !state.serviceAccountPath);
  if (settingsDirty) return;
  $('spreadsheetId').value = state.spreadsheetId;
  $('pricingSpreadsheetId').value = state.pricingSpreadsheetId || '';
  $('priceMatrixSpreadsheetId').value = state.priceMatrixSpreadsheetId || '';
  $('inventoryFolder').value = state.inventoryFolder || '';
  $('stockSource').value = state.stockSource === 'laptopdb' ? 'laptopdb' : 'csv';
  $('inventoryFolder').disabled = state.stockSource === 'laptopdb';
  const interval = $('syncInterval');
  if (![...interval.options].some((option) => Number(option.value) === state.syncIntervalMinutes)) {
    interval.add(new Option(`${state.syncIntervalMinutes} minutes`, state.syncIntervalMinutes));
  }
  interval.value = String(state.syncIntervalMinutes);
  $('port').value = state.port;
  $('autoStart').checked = state.autoStart;
  $('allowWithoutLogin').checked = state.allowWithoutLogin;
}

function renderData() {
  $('dbPath').textContent = state.database.path ? state.database.path.split(/[\\/]/).pop() : '';
  $('dbPath').title = state.database.path || '';
  const list = $('tableList');
  list.replaceChildren();
  if (!state.database.tables.length) {
    list.innerHTML = '<div class="empty">No data yet — run a sync.</div>';
    return;
  }
  state.database.tables.forEach(({ name, rowCount }) => {
    const item = document.createElement('div');
    item.className = 'table-item';
    const label = document.createElement('span');
    label.className = 'table-name';
    label.textContent = name.replace(/_/g, ' ');
    label.title = name;
    const count = document.createElement('span');
    count.className = 'table-count';
    count.textContent = rowCount.toLocaleString();
    item.append(label, count);
    item.title = `Open ${name} in the Data tab`;
    item.addEventListener('click', () => openSheet(name));
    list.appendChild(item);
  });
}

function renderPriceChanges() {
  const count = state.priceChangeCount || 0;
  $('priceChangesHeadline').textContent = count
    ? `${count} price update${count === 1 ? '' : 's'} kept (last 30 days)`
    : 'No price changes kept';
  $('clearPriceChanges').disabled = !count;
}

function renderClientRelease() {
  renderPriceChanges();
  const release = state.clientRelease;
  if (!release) return;
  $('clientReleaseHeadline').textContent = release.version
    ? `Newest release: v${release.version}`
    : release.error ? 'Could not reach GitHub' : 'Checking GitHub…';
  const parts = [];
  if (release.version) parts.push(`${release.upToDate} of ${release.deviceCount} online laptops run it`);
  if (release.error) parts.push(release.error);
  if (release.checkedAt) parts.push(`checked ${timeAgo(release.checkedAt)}`);
  $('clientReleaseDetail').textContent = parts.join(' · ');
}

// Updates tab: this server's version and its own update (server/updater.js).
function renderServerUpdate() {
  const update = state.serverUpdate || { state: 'disabled' };
  const ready = update.state === 'ready';
  $('serverVersion').textContent = `Sales Tools Server ${state.version}`;
  $('updateBadge').hidden = !ready;
  $('installServerUpdate').hidden = !ready;
  $('installServerUpdate').disabled = state.syncing;
  $('checkServerUpdate').disabled = ['disabled', 'checking', 'downloading', 'ready'].includes(update.state);
  $('serverUpdateProgressWrap').hidden = update.state !== 'downloading';
  $('serverUpdateProgressBar').style.width = `${Math.max(5, update.percent || 0)}%`;
  const headlines = {
    disabled: 'Updates work in the installed server only',
    idle: 'Up to date',
    checking: 'Checking GitHub…',
    downloading: `Downloading ${update.version || 'update'}… ${update.percent || 0}%`,
    ready: `Version ${update.version} is ready to install`,
    error: 'Could not check for updates'
  };
  $('serverUpdateHeadline').textContent = headlines[update.state] || '—';
  const parts = [];
  if (ready) parts.push(state.syncing ? 'Waiting for the sync to finish' : 'Installs tonight at 11 PM, or click Restart and update');
  if (update.state === 'error' && update.error) parts.push(update.error);
  if (update.state === 'disabled') parts.push('Started with npm; install the server to get updates');
  if (update.checkedAt) parts.push(`checked ${timeAgo(update.checkedAt)}`);
  $('serverUpdateDetail').textContent = parts.join(' · ');
}

// ---------- Data health: sheet problems after each sync (server/data-health.js) ----------

let healthCheckedAt = null;

function healthBadge() {
  const total = state.dataHealth ? state.dataHealth.total : 0;
  $('healthBadge').hidden = !total;
  $('healthBadge').textContent = total;
  // A new check (after a sync) while the tab is open: show it.
  if (currentView === 'health' && state.dataHealth && state.dataHealth.checkedAt !== healthCheckedAt) loadHealth();
}

async function loadHealth(recheck = false, button = null) {
  const report = await run(button, () => api.getDataHealth(recheck), recheck ? 'Checked again' : '');
  if (report) renderHealth(report);
}

function healthCopyCell(tr, item) {
  const cell = tr.insertCell();
  cell.className = 'text-end';
  const copy = document.createElement('button');
  copy.className = 'btn btn-sm btn-light btn-icon';
  copy.title = 'Copy the item code';
  copy.innerHTML = '<i class="bi bi-clipboard"></i> Copy';
  copy.addEventListener('click', () => run(copy, () => api.copyText(item), 'Item code copied'));
  cell.appendChild(copy);
}

function healthFlag(cell, ok, okText, badText) {
  const span = document.createElement('span');
  span.className = `health-flag ${ok ? 'good' : 'bad'}`;
  span.textContent = ok ? okText : badText;
  cell.appendChild(span);
}

function healthEmpty(rows, columns, message) {
  rows.innerHTML = `<tr><td colspan="${columns}" class="empty text-center py-4">${message}</td></tr>`;
}

function healthCount(id, count) {
  $(id).textContent = count;
  $(id).classList.toggle('is-alert', count > 0);
}

function renderHealth(report) {
  healthCheckedAt = report.checkedAt;
  $('healthHeadline').textContent = report.total
    ? `${report.total} problem${report.total === 1 ? '' : 's'} to fix in the sheets`
    : 'No problems found';
  $('healthDetail').textContent = `${report.recommendedCount} recommended laptops checked · ${formatTime(report.checkedAt, true)} (${timeAgo(report.checkedAt)})`;

  const priceMatrix = report.priceMatrix || [];
  $('healthPricePanel').hidden = !priceMatrix.length;
  $('healthPriceCount').textContent = priceMatrix.length;
  $('healthPriceRows').replaceChildren(...priceMatrix.map((entry) => {
    const tr = document.createElement('tr');
    tr.insertCell().textContent = entry.where;
    healthFlag(tr.insertCell(), false, '', entry.error);
    return tr;
  }));

  healthCount('healthMissingCount', report.missing.length);
  const missingRows = $('healthMissingRows');
  missingRows.replaceChildren();
  if (!report.missing.length) {
    healthEmpty(missingRows, 4, report.laptopDatabaseSynced
      ? 'Every recommended laptop is in LAPTOP DB.'
      : 'LAPTOP DB has not been synced yet (it is read at the next sync).');
  }
  report.missing.forEach((entry) => {
    const tr = missingRows.insertRow();
    tr.insertCell().textContent = entry.item;
    healthFlag(tr.insertCell(), entry.hasPrice, 'Has a price', 'No price');
    const used = tr.insertCell();
    used.className = 'muted-small';
    used.textContent = entry.usedIn;
    healthCopyCell(tr, entry.item);
  });

  const endOfLife = report.endOfLife || [];
  healthCount('healthEolCount', endOfLife.length);
  const eolRows = $('healthEolRows');
  eolRows.replaceChildren();
  if (!endOfLife.length) healthEmpty(eolRows, 4, 'No recommended laptop is marked end of life.');
  endOfLife.forEach((entry) => {
    const tr = eolRows.insertRow();
    tr.insertCell().textContent = entry.item;
    tr.insertCell().textContent = entry.where;
    const used = tr.insertCell();
    used.className = 'muted-small';
    used.textContent = entry.usedIn;
    healthCopyCell(tr, entry.item);
  });

  healthCount('healthDuplicateCount', report.duplicates.length);
  const duplicateRows = $('healthDuplicateRows');
  duplicateRows.replaceChildren();
  if (!report.duplicates.length) healthEmpty(duplicateRows, 3, 'No item is listed twice in SPECS with different prices.');
  report.duplicates.forEach((entry) => {
    const tr = duplicateRows.insertRow();
    tr.insertCell().textContent = entry.item;
    tr.insertCell().textContent = entry.rows
      .map(({ row, price }) => `${row ? `Row ${row}` : 'A row'}: ${price ? `₱${Number(price).toLocaleString('en-PH')}` : 'no price'}`)
      .join(' · ');
    healthCopyCell(tr, entry.item);
  });

  const media = [
    ...report.noPicture.map((entry) => ({ ...entry, missing: 'Picture' })),
    ...report.noOs.map((entry) => ({ ...entry, missing: 'OS' })),
    ...(report.noIcon || []).map((entry) => ({ ...entry, missing: 'KSP picture' })),
    ...(report.noMtm || []).map((entry) => ({ ...entry, missing: 'Part number (MTM)' })),
    ...(report.noPromoIcon || []).map((entry) => ({ ...entry, missing: 'Promo picture' }))
  ].sort((a, b) => a.item.localeCompare(b.item));
  healthCount('healthMediaCount', media.length);
  const mediaRows = $('healthMediaRows');
  mediaRows.replaceChildren();
  if (!media.length) healthEmpty(mediaRows, 5, 'Every laptop has a picture, an OS and a part number, and every KSP and promo has a picture.');
  media.forEach((entry) => {
    const tr = mediaRows.insertRow();
    tr.insertCell().textContent = entry.item;
    healthFlag(tr.insertCell(), false, '', entry.missing);
    tr.insertCell().textContent = entry.where;
    const used = tr.insertCell();
    used.className = 'muted-small';
    used.textContent = entry.usedIn;
    healthCopyCell(tr, entry.item);
  });
}

$('recheckHealth').addEventListener('click', (event) => loadHealth(true, event.currentTarget));

function render(nextState) {
  state = nextState;
  renderServerUpdate();
  healthBadge();
  renderStatus();
  renderConnection();
  renderSync();
  renderSettings();
  renderData();
  renderClientRelease();
  renderBackups();
  renderSheetTabs();
  $('onlineBadge').hidden = !state.onlineDevices;
  $('onlineBadge').textContent = state.onlineDevices;
  // A sync or restore changed the data: refresh the open sheet.
  if (sheet.loadedVersion !== null && sheet.loadedVersion !== state.dataVersion && currentView === 'data') loadSheet();
}

function addLog(entry) {
  const item = document.createElement('li');
  item.className = `log-${entry.level}`;
  item.hidden = entry.level === 'request' && !$('showRequests').checked;
  const time = document.createElement('span');
  time.className = 'log-time';
  time.textContent = formatTime(entry.time);
  const icon = document.createElement('i');
  icon.className = `bi ${LOG_ICONS[entry.level] || LOG_ICONS.info}`;
  const message = document.createElement('span');
  message.textContent = entry.message;
  item.append(time, icon, message);
  const list = $('logList');
  list.prepend(item);
  while (list.children.length > 300) list.lastElementChild.remove();
}

// ---------- Logo ----------

// The GigaHertz header logo from the LOGO sheet replaces the placeholder icon.
function applyLogos({ header } = {}) {
  const logo = $('headerLogo');
  if (header) logo.src = header;
  logo.hidden = !header;
  $('brandMark').hidden = Boolean(header);
  $('brandCompany').hidden = Boolean(header);
}

api.onLogos(applyLogos);
api.getLogos().then(applyLogos);

// ---------- Tabs ----------

let currentView = 'overview';

function showView(view) {
  currentView = view;
  document.querySelectorAll('.nav-tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.view === view));
  document.querySelectorAll('.view').forEach((section) => { section.hidden = section.id !== `view-${view}`; });
  $('main').classList.toggle('is-data', view === 'data');
  if (view === 'data' && !sheet.table && state && state.database.tables.length) openSheet(state.database.tables[0].name);
  if (view === 'devices') loadDevices();
  if (view === 'users') loadUsers();
  if (view === 'prices') loadPriceChanges();
  if (view === 'health') loadHealth();
}

document.querySelectorAll('.nav-tab').forEach((tab) => tab.addEventListener('click', () => showView(tab.dataset.view)));

// ---------- Data: spreadsheet view ----------

const PAGE_SIZE = 100;
const sheet = { table: '', offset: 0, search: '', total: 0, columns: [], rows: [], loadedVersion: null, request: 0 };

function columnLetter(index) {
  let letter = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) letter = String.fromCharCode(65 + ((n - 1) % 26)) + letter;
  return letter;
}

function renderSheetTabs() {
  const tabs = $('sheetTabs');
  tabs.replaceChildren();
  state.database.tables.forEach(({ name, rowCount }) => {
    const tab = document.createElement('button');
    tab.className = `sheet-tab${name === sheet.table ? ' active' : ''}`;
    tab.setAttribute('role', 'tab');
    tab.textContent = name.replace(/_/g, ' ');
    const count = document.createElement('small');
    count.textContent = rowCount.toLocaleString();
    tab.appendChild(count);
    tab.addEventListener('click', () => openSheet(name));
    tabs.appendChild(tab);
  });
}

function openSheet(name) {
  if (currentView !== 'data') showView('data');
  sheet.table = name;
  sheet.offset = 0;
  sheet.search = '';
  $('sheetSearch').value = '';
  renderSheetTabs();
  loadSheet();
}

async function loadSheet() {
  if (!sheet.table) return;
  const request = ++sheet.request;
  const result = await run(null, () => api.getTableData(sheet.table, { limit: PAGE_SIZE, offset: sheet.offset, search: sheet.search }));
  if (!result || request !== sheet.request) return;
  Object.assign(sheet, { columns: result.columns, rows: result.rows, total: result.total, loadedVersion: state.dataVersion });
  renderSheet();
}

// Sheet row number from the row id (item_0012 is row 12 in Google Sheets).
function sheetRowNumber(row, index) {
  const match = /^item_(\d+)$/.exec(String(row.id || ''));
  return match ? Number(match[1]) : sheet.offset + index + 1;
}

function highlight(cell, text) {
  const query = sheet.search.toLowerCase();
  const at = query ? text.toLowerCase().indexOf(query) : -1;
  if (at < 0) {
    cell.textContent = text;
    return;
  }
  const mark = document.createElement('mark');
  mark.textContent = text.slice(at, at + query.length);
  cell.append(text.slice(0, at), mark, text.slice(at + query.length));
}

function selectCell(cell, ref, value) {
  document.querySelectorAll('#sheetGrid td.selected').forEach((item) => item.classList.remove('selected'));
  cell.classList.add('selected');
  $('formulaRef').textContent = ref;
  $('formulaValue').textContent = value === '' ? '(empty)' : value;
}

function renderSheet() {
  const columns = sheet.columns.filter((column) => column !== 'id');
  $('sheetTitle').textContent = sheet.table.replace(/_/g, ' ');
  const first = sheet.total ? sheet.offset + 1 : 0;
  const last = Math.min(sheet.offset + PAGE_SIZE, sheet.total);
  $('sheetCount').textContent = `${first.toLocaleString()}–${last.toLocaleString()} of ${sheet.total.toLocaleString()} rows${sheet.search ? ' matching' : ''} · ${columns.length} columns`;
  $('sheetPrev').disabled = sheet.offset === 0;
  $('sheetNext').disabled = last >= sheet.total;
  $('formulaRef').textContent = '—';
  $('formulaValue').textContent = 'Click a cell to see its full value.';

  const grid = $('sheetGrid');
  grid.replaceChildren();
  if (!sheet.rows.length) {
    const row = grid.insertRow();
    const cell = row.insertCell();
    cell.className = 'sheet-empty';
    cell.textContent = sheet.search ? 'No rows match your search.' : 'This sheet is empty.';
    return;
  }

  const head = grid.createTHead().insertRow();
  const corner = document.createElement('th');
  corner.className = 'row-head';
  corner.textContent = 'Row';
  head.appendChild(corner);
  columns.forEach((column, index) => {
    const th = document.createElement('th');
    const letter = document.createElement('span');
    letter.className = 'col-letter';
    letter.textContent = columnLetter(index);
    th.append(letter, column);
    th.title = column;
    head.appendChild(th);
  });

  const body = grid.createTBody();
  sheet.rows.forEach((row, rowIndex) => {
    const tr = body.insertRow();
    const rowNumber = sheetRowNumber(row, rowIndex);
    const rowHead = document.createElement('th');
    rowHead.className = 'row-head';
    rowHead.textContent = rowNumber;
    tr.appendChild(rowHead);
    columns.forEach((column, columnIndex) => {
      const value = row[column] === null || row[column] === undefined ? '' : String(row[column]);
      const cell = tr.insertCell();
      highlight(cell, value.replace(/\s*\n\s*/g, ' ⏎ '));
      cell.addEventListener('click', () => selectCell(cell, `${columnLetter(columnIndex)}${rowNumber} · ${column}`, value));
    });
  });
  $('sheetGridWrap').scrollTo({ top: 0 });
}

let searchTimer;
$('sheetSearch').addEventListener('input', (event) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    sheet.search = event.target.value.trim();
    sheet.offset = 0;
    loadSheet();
  }, 250);
});
$('sheetPrev').addEventListener('click', () => { sheet.offset = Math.max(0, sheet.offset - PAGE_SIZE); loadSheet(); });
$('sheetNext').addEventListener('click', () => { sheet.offset += PAGE_SIZE; loadSheet(); });
$('sheetReload').addEventListener('click', () => loadSheet());

// ---------- Devices ----------

function renderDevices(list) {
  $('devOnline').textContent = list.filter((device) => device.online && device.authorized).length;
  $('devTotal').textContent = list.length;
  const rows = $('deviceRows');
  rows.replaceChildren();
  if (!list.length) {
    rows.innerHTML = '<tr><td colspan="12" class="empty text-center py-4">No SalesKit laptop has connected yet.</td></tr>';
    return;
  }
  list.forEach((device) => {
    const tr = rows.insertRow();
    const addCell = (value, className = '') => {
      const cell = tr.insertCell();
      cell.textContent = value || '—';
      cell.className = className;
      return cell;
    };
    const [status, label] = !device.authorized ? ['rejected', 'Wrong key']
      : device.needsLogin ? ['offline', 'Not signed in']
        : device.online ? ['online', 'Online'] : ['offline', 'Offline'];
    const badge = document.createElement('span');
    badge.className = `state-badge state-${status}`;
    badge.textContent = label;
    tr.insertCell().appendChild(badge);

    const account = device.account;
    const userCell = addCell(account ? account.displayName : device.user ? `(${device.user})` : '', account ? 'device-name' : 'muted-small');
    userCell.title = account ? `Signed in as ${account.username}` : 'Not signed in. Shows the Windows user, if known.';
    addCell(account ? branchLabel(account.branch) : '', account ? 'fw-semibold' : '');
    // What SalesKit shows right now (reported by 1.0.10 and newer while the laptop is online).
    const showing = device.online && device.showing;
    const showingCell = addCell(showing
      ? (showing.idle ? `Idle · ${showing.text}` : showing.text)
      : '', showing && !showing.idle ? (showing.banner ? 'showing-banner' : '') : 'muted-small');
    if (showing && showing.since) {
      const since = document.createElement('div');
      since.className = 'muted-small';
      since.textContent = `since ${timeAgo(showing.since).replace(' ago', '')}`;
      showingCell.appendChild(since);
      showingCell.title = `Since ${formatTime(showing.since, true)}`;
    }
    // The Laptop SKU staff chose (SalesKit 1.0.34+) first, then the brand and model Windows reports.
    const laptop = [device.make, device.model].filter(Boolean).join(' · ');
    const laptopCell = addCell(device.sku || laptop);
    if (device.sku && laptop) {
      const windows = document.createElement('div');
      windows.className = 'muted-small';
      windows.textContent = laptop;
      laptopCell.appendChild(windows);
    }
    addCell(device.name || 'Unknown (SalesKit 1.0.1 or older)', device.name ? '' : 'muted-small');
    addCell(device.address, 'muted-small');
    addCell(device.version ? `v${device.version}` : '');
    const refresh = tr.insertCell();
    if (device.lastRefresh) {
      const when = document.createElement('div');
      when.textContent = formatTime(device.lastRefresh, true);
      const detail = document.createElement('div');
      const current = device.lastRefreshVersion === state.dataVersion;
      detail.className = `data-tag ${current ? 'is-current' : 'is-old'}`;
      detail.textContent = `${timeAgo(device.lastRefresh)} · ${current ? 'latest data' : 'older data'}`;
      refresh.title = current ? 'This laptop has the current data.' : 'The data changed after this laptop last loaded it.';
      refresh.append(when, detail);
    } else {
      refresh.textContent = '—';
    }
    addCell(timeAgo(device.lastSeen)).title = formatTime(device.lastSeen, true);
    addCell(device.requests.toLocaleString(), 'muted-small');
    const forget = document.createElement('button');
    forget.className = 'btn btn-sm btn-light btn-icon';
    forget.title = 'Remove from this list';
    forget.innerHTML = '<i class="bi bi-x-lg"></i>';
    forget.addEventListener('click', () => run(forget, () => api.forgetDevice(device.key)).then((next) => next && renderDevices(next)));
    const actions = tr.insertCell();
    actions.className = 'text-end';
    actions.appendChild(forget);
  });
}

function renderRejected(list) {
  $('devRejected').textContent = list.length;
  const rows = $('rejectedRows');
  rows.replaceChildren();
  if (!list.length) {
    rows.innerHTML = '<tr><td colspan="5" class="empty text-center py-4">No refused connections.</td></tr>';
    return;
  }
  list.forEach((entry) => {
    const tr = rows.insertRow();
    [entry.address, entry.requests.toLocaleString(), timeAgo(entry.lastSeen), formatTime(entry.firstSeen, true), entry.lastPath || '']
      .forEach((value, index) => {
        const cell = tr.insertCell();
        cell.textContent = value;
        if (index > 0) cell.className = 'muted-small';
      });
  });
}

async function loadDevices() {
  const [list, rejected] = await Promise.all([run(null, api.getDevices), run(null, api.getRejected)]);
  if (list) renderDevices(list);
  if (rejected) renderRejected(rejected);
  loadActivitySummary();
}

const ACTIVITY_KINDS = { banner: 'Banner', clearance: 'Clearance banner', 'feature-banner': 'Feature banner' };

async function loadActivitySummary() {
  const summary = await run(null, () => api.getActivitySummary(Number($('activityDays').value)));
  const topRows = $('activityTopRows');
  const branchRows = $('activityBranchRows');
  topRows.replaceChildren();
  branchRows.replaceChildren();
  if (!summary || !summary.total) {
    $('activityTotal').textContent = '';
    topRows.innerHTML = '<tr><td colspan="5" class="empty text-center py-4">No banners shown in this period yet (SalesKit 1.0.10 and newer report them).</td></tr>';
    return;
  }
  $('activityTotal').textContent = `${summary.total.toLocaleString()} banners shown`;
  const cells = (tr, values) => values.forEach((value) => { tr.insertCell().textContent = value; });
  summary.top.forEach((row) => {
    const tr = topRows.insertRow();
    cells(tr, [
      row.kind === 'feature-banner' ? `Feature banner · ${row.detail}` : (row.detail || ACTIVITY_KINDS[row.kind] || row.kind),
      row.item || '—',
      row.times.toLocaleString(),
      row.branches.toLocaleString(),
      timeAgo(row.last)
    ]);
  });
  summary.branches.forEach((row) => {
    const tr = branchRows.insertRow();
    cells(tr, [row.branch ? branchLabel(row.branch) : '(no login)', row.times.toLocaleString(), row.laptops.toLocaleString()]);
  });
}

$('activityDays').addEventListener('change', loadActivitySummary);

$('clearRejected').addEventListener('click', (event) => run(event.currentTarget, api.clearRejected).then((next) => next && renderRejected(next)));

api.onDevices((list) => { if (currentView === 'devices') renderDevices(list); });
// Online/offline depends on time passing, so refresh the list while it is shown.
setInterval(() => { if (currentView === 'devices') loadDevices(); }, 30 * 1000);

// ---------- Users ----------

function branchLabel(branch) {
  if (branch === 'ALL' || branch === 'ALL BRANCHES') return 'All branches';
  return branch === 'HO' ? 'HO (all branches)' : branch;
}

// The last user list from the server; the search box filters it by name, username or branch.
let allUsers = [];

function renderUsers(list) {
  allUsers = list;
  const active = list.filter((user) => !user.disabled).length;
  const query = $('userSearch').value.trim().toLowerCase();
  const shown = query
    ? list.filter((user) => [user.displayName, user.username, user.branch, branchLabel(user.branch)]
      .some((value) => String(value || '').toLowerCase().includes(query)))
    : list;
  $('userSummary').textContent = `${query ? `${shown.length} of ` : ''}${list.length} user${list.length === 1 ? '' : 's'} · ${active} active`;
  const rows = $('userRows');
  rows.replaceChildren();
  if (!list.length) {
    rows.innerHTML = '<tr><td colspan="8" class="empty text-center py-4">No users yet. Add the first one above.</td></tr>';
    return;
  }
  if (!shown.length) {
    rows.innerHTML = '<tr><td colspan="8" class="empty text-center py-4">No user matches this search.</td></tr>';
    return;
  }
  shown.forEach((user) => {
    const tr = rows.insertRow();
    const badge = document.createElement('span');
    badge.className = `state-badge ${user.disabled ? 'state-rejected' : 'state-online'}`;
    badge.textContent = user.disabled ? 'Disabled' : 'Active';
    const stateCell = tr.insertCell();
    stateCell.appendChild(badge);
    // Server admins may also open this server on the web (http://<server>:<port>/server).
    if (user.serverAdmin) {
      const admin = document.createElement('span');
      admin.className = 'state-badge state-online ms-1';
      admin.style.background = '#e0e7ff';
      admin.style.color = '#1e3a8a';
      admin.title = 'Can open this server on the web';
      admin.innerHTML = '<i class="bi bi-shield-lock"></i> Server admin';
      stateCell.appendChild(admin);
    }
    const addCell = (value, className = '') => {
      const cell = tr.insertCell();
      cell.textContent = value || '—';
      cell.className = className;
      return cell;
    };
    addCell(user.displayName, 'device-name');
    addCell(user.username, 'muted-small');
    passwordCell(tr.insertCell(), user);
    const branch = addCell(branchLabel(user.branch), 'fw-semibold');
    branch.title = 'Click to change the branch';
    branch.style.cursor = 'pointer';
    branch.addEventListener('click', () => editBranch(user, branch));
    const recent = user.lastLogin && Date.now() - new Date(user.lastLogin).getTime() < 24 * 60 * 60 * 1000;
    addCell(user.lastLogin ? `${formatTime(user.lastLogin, true)}${recent ? ` (${timeAgo(user.lastLogin)})` : ''}` : 'Never', 'muted-small');
    addCell(user.activeSessions ? `Yes (${user.activeSessions})` : 'No', user.activeSessions ? 'text-success fw-semibold' : 'muted-small');

    const actions = tr.insertCell();
    const box = document.createElement('div');
    box.className = 'user-actions';
    const button = (html, className, title, handler) => {
      const element = document.createElement('button');
      element.className = `btn btn-sm ${className} btn-icon`;
      element.innerHTML = html;
      element.title = title;
      element.addEventListener('click', () => handler(element));
      box.appendChild(element);
    };
    button('<i class="bi bi-key"></i> Password', 'btn-light', 'Reset the password (shown so you can give it to the user)', () => askPassword(user));
    if (user.activeSessions) {
      button('<i class="bi bi-box-arrow-right"></i>', 'btn-light', 'Sign out now', (element) =>
        run(element, () => api.signOutUser(user.username), `${user.displayName} signed out`).then((next) => next && renderUsers(next)));
    }
    button(user.serverAdmin ? '<i class="bi bi-shield-fill-check"></i>' : '<i class="bi bi-shield-lock"></i>',
      user.serverAdmin ? 'btn-primary' : 'btn-light',
      user.serverAdmin ? 'Server admin: can open this server on the web. Click to remove.' : 'Make server admin: can open this server on the web',
      (element) => {
        if (!user.serverAdmin && !confirm(`Let ${user.displayName} (${user.username}) open and manage this server on the web? They can change settings, users and passwords.`)) return;
        run(element, () => api.updateUser(user.username, { serverAdmin: !user.serverAdmin }),
          user.serverAdmin ? 'No longer a server admin' : 'Now a server admin').then((next) => next && renderUsers(next));
      });
    button(user.disabled ? '<i class="bi bi-person-check"></i> Enable' : '<i class="bi bi-person-slash"></i> Disable',
      user.disabled ? 'btn-outline-success' : 'btn-outline-secondary',
      user.disabled ? 'Allow this user to log in again' : 'Block this user and sign them out',
      (element) => run(element, () => api.updateUser(user.username, { disabled: !user.disabled }),
        user.disabled ? 'User enabled' : 'User disabled').then((next) => next && renderUsers(next)));
    button('<i class="bi bi-trash3"></i>', 'btn-outline-danger', 'Delete this user', (element) => {
      if (!confirm(`Delete ${user.displayName} (${user.username})? They will no longer be able to log in.`)) return;
      run(element, () => api.removeUser(user.username), 'User deleted').then((next) => next && renderUsers(next));
    });
    actions.appendChild(box);
  });
}

async function loadUsers() {
  const [list, branches] = await Promise.all([run(null, api.getUsers), run(null, api.getBranches)]);
  if (list) renderUsers(list);
  if (branches) {
    $('branchOptions').replaceChildren(new Option('All branches (managers)', 'ALL'), ...branches.map((branch) => new Option(branch, branch)));
  }
}

// Inline branch editor: the cell becomes a small text field with the branch list.
function editBranch(user, cell) {
  if (cell.querySelector('input')) return;
  const input = document.createElement('input');
  input.className = 'form-control form-control-sm';
  input.style.width = '110px';
  input.value = user.branch;
  input.setAttribute('list', 'branchOptions');
  cell.replaceChildren(input);
  input.focus();
  input.select();
  let done = false;
  const finish = (save) => {
    if (done) return;
    done = true;
    const value = input.value.trim().toUpperCase();
    if (!save || !value || value === user.branch) {
      cell.textContent = branchLabel(user.branch);
      return;
    }
    run(null, () => api.updateUser(user.username, { branch: value }), `Branch set to ${branchLabel(value)}; ${user.displayName} must log in again`)
      .then((next) => (next ? renderUsers(next) : (cell.textContent = branchLabel(user.branch))));
  };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') finish(true);
    if (event.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
}

$('userSearch').addEventListener('input', () => renderUsers(allUsers));

// Password column: hidden dots, the eye shows the user's current password (asked from the server each time), Copy.
// Passwords set before the server kept a copy cannot be shown: "Reset to view" opens the Password dialog.
function passwordCell(cell, user) {
  if (!user.passwordViewable) {
    const reset = document.createElement('button');
    reset.className = 'btn btn-sm btn-link p-0 muted-small';
    reset.textContent = 'Reset to view';
    reset.title = 'This password was set before passwords could be viewed. Set a new one to see it here.';
    reset.addEventListener('click', () => askPassword(user));
    cell.appendChild(reset);
    return;
  }
  const box = document.createElement('span');
  box.className = 'user-password';
  const value = document.createElement('code');
  value.textContent = '••••••••';
  const eye = document.createElement('button');
  eye.className = 'btn btn-sm btn-light';
  eye.title = 'Show the password';
  eye.innerHTML = '<i class="bi bi-eye"></i>';
  const copy = document.createElement('button');
  copy.className = 'btn btn-sm btn-light';
  copy.title = 'Copy the password';
  copy.innerHTML = '<i class="bi bi-clipboard"></i>';
  let shown = false;
  const fetchPassword = async (button) => {
    const password = await run(button, () => api.revealPassword(user.username));
    if (!password) toast('This password cannot be shown. Set a new one to see it here.', true);
    return password;
  };
  eye.addEventListener('click', async () => {
    if (shown) {
      shown = false;
      value.textContent = '••••••••';
      eye.innerHTML = '<i class="bi bi-eye"></i>';
      eye.title = 'Show the password';
      return;
    }
    const password = await fetchPassword(eye);
    if (!password) return;
    shown = true;
    value.textContent = password;
    eye.innerHTML = '<i class="bi bi-eye-slash"></i>';
    eye.title = 'Hide the password';
  });
  copy.addEventListener('click', async () => {
    const password = await fetchPassword(copy);
    if (password) run(copy, () => api.copyText(password), 'Password copied');
  });
  box.append(value, eye, copy);
  cell.appendChild(box);
}

// Password boxes: show / hide, a random password that is easy to read out (no 0/O, 1/l/I), and Copy.
// Passwords are stored as one-way hashes, so they can only be seen here, while being set.
const PASSWORD_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
function randomPassword(length = 10) {
  const values = crypto.getRandomValues(new Uint32Array(length));
  return Array.from(values, (value) => PASSWORD_LETTERS[value % PASSWORD_LETTERS.length]).join('');
}

function revealPassword(id, show) {
  const input = $(id);
  input.type = show ? 'text' : 'password';
  document.querySelectorAll(`[data-reveal="${id}"]`).forEach((button) => {
    button.innerHTML = show ? '<i class="bi bi-eye-slash"></i>' : '<i class="bi bi-eye"></i>';
    button.title = show ? 'Hide the password' : 'Show the password';
  });
}

document.addEventListener('click', (event) => {
  const reveal = event.target.closest('[data-reveal]');
  const generate = event.target.closest('[data-generate]');
  const copy = event.target.closest('[data-copy]');
  if (reveal) revealPassword(reveal.dataset.reveal, $(reveal.dataset.reveal).type === 'password');
  if (generate) {
    $(generate.dataset.generate).value = randomPassword();
    revealPassword(generate.dataset.generate, true);
  }
  if (copy) {
    const value = $(copy.dataset.copy).value;
    if (!value) toast('Type or generate a password first', true);
    else run(copy, () => api.copyText(value), 'Password copied');
  }
});

let passwordUser = null;
function askPassword(user) {
  passwordUser = user;
  $('passwordDialogFor').textContent = `For ${user.displayName} (${user.username}). They will be asked to log in again.`;
  $('passwordInput').value = '';
  revealPassword('passwordInput', false);
  $('passwordDialog').showModal();
  $('passwordInput').focus();
}
$('passwordCancel').addEventListener('click', () => $('passwordDialog').close());
$('passwordForm').addEventListener('submit', (event) => {
  event.preventDefault();
  const user = passwordUser;
  run(event.submitter, () => api.setUserPassword(user.username, $('passwordInput').value), 'Password changed').then((next) => {
    if (!next) return;
    $('passwordDialog').close();
    renderUsers(next);
  });
});

$('addUserForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const next = await run(event.submitter, () => api.createUser({
    username: $('newUsername').value,
    displayName: $('newDisplayName').value,
    branch: $('newBranch').value,
    password: $('newPassword').value
  }), 'User added');
  if (!next) return;
  event.target.reset();
  revealPassword('newPassword', false);
  renderUsers(next);
});

// ---------- Backups ----------

const BACKUP_REASONS = { 'before-sync': 'Before a sync', manual: 'Manual', 'before-restore': 'Before a restore' };

function formatSize(bytes) {
  return bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

function renderBackups() {
  const rows = $('backupRows');
  rows.replaceChildren();
  if (!state.backups.length) {
    rows.innerHTML = '<tr><td colspan="4" class="empty text-center py-4">No backups yet. One is made automatically before the next sync that changes data.</td></tr>';
    return;
  }
  state.backups.forEach((backup) => {
    const tr = rows.insertRow();
    tr.insertCell().textContent = `${formatTime(backup.createdAt, true)} (${timeAgo(backup.createdAt)})`;
    tr.insertCell().textContent = BACKUP_REASONS[backup.reason] || backup.reason;
    const size = tr.insertCell();
    size.className = 'muted-small';
    size.textContent = formatSize(backup.size);
    const actions = tr.insertCell();
    actions.className = 'text-end';
    const restore = document.createElement('button');
    restore.className = 'btn btn-sm btn-outline-danger btn-icon';
    restore.innerHTML = '<i class="bi bi-arrow-counterclockwise"></i> Restore';
    restore.addEventListener('click', () => {
      if (!confirm(`Restore the data from ${formatTime(backup.createdAt, true)}?\n\nUser accounts also go back to how they were then (including passwords). The current data is backed up first, and every SalesKit laptop reloads the restored data. The next sync from Google Sheets updates the sheet data again.`)) return;
      run(restore, () => api.restoreBackup(backup.name), 'Backup restored').then((next) => next && render(next));
    });
    actions.appendChild(restore);
  });
}

// ---------- Price changes: filter, pick and delete ----------

let priceEvents = [];
let shownPrices = [];
const selectedPrices = new Set();
const priceKey = (eventId, index) => `${eventId}:${index}`;

async function loadPriceChanges() {
  try {
    priceEvents = await api.getPriceChanges();
  } catch {
    priceEvents = [];
  }
  renderPriceRows();
}

const PESO = (value) => (value === null || value === undefined ? '—' : `₱${Number(value).toLocaleString('en-PH')}`);
const KIND = { changed: 'Changed', added: 'New', removed: 'Removed' };

function priceCell(change, field) {
  const cell = document.createElement('td');
  const before = change.before ? change.before[field] : null;
  const after = change.after ? change.after[field] : null;
  if (change.kind === 'changed' && before !== after) {
    const old = document.createElement('span');
    old.className = 'old';
    old.textContent = PESO(before);
    const now = document.createElement('span');
    now.className = after < before ? 'down' : 'up';
    now.textContent = PESO(after);
    cell.append(old, ' → ', now);
  } else {
    cell.textContent = PESO(change.kind === 'removed' ? before : after);
  }
  return cell;
}

function renderPriceRows() {
  const from = $('pricesFrom').value ? new Date($('pricesFrom').value) : null;
  const to = $('pricesTo').value ? new Date($('pricesTo').value) : null;
  const query = $('pricesSearch').value.trim().toLowerCase();
  shownPrices = [];
  [...priceEvents].reverse().forEach((event) => {
    const at = new Date(event.at);
    if ((from && at < from) || (to && at > to)) return;
    event.changes.forEach((change, index) => {
      const text = `${change.itemCode} ${change.promoTitle || ''} ${change.branch || ''}`.toLowerCase();
      if (query && !text.includes(query)) return;
      shownPrices.push({ event, change, index });
    });
  });
  const rows = $('priceRows');
  rows.replaceChildren();
  if (!shownPrices.length) {
    rows.innerHTML = '<tr><td colspan="7" class="empty text-center py-4">No price changes for this filter.</td></tr>';
  }
  shownPrices.forEach(({ event, change, index }) => {
    const tr = rows.insertRow();
    const pick = tr.insertCell();
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.className = 'form-check-input';
    box.checked = selectedPrices.has(priceKey(event.id, index));
    box.addEventListener('change', () => {
      if (box.checked) selectedPrices.add(priceKey(event.id, index));
      else selectedPrices.delete(priceKey(event.id, index));
      updatePriceButtons();
    });
    pick.appendChild(box);
    tr.insertCell().textContent = new Date(event.at).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    const item = tr.insertCell();
    item.className = 'price-item';
    item.textContent = change.itemCode;
    const details = document.createElement('small');
    // A renamed promo (server/price-watch.js pairRenames): old → new title.
    const promo = change.previousPromoTitle ? `${change.previousPromoTitle} → ${change.promoTitle}` : change.promoTitle;
    details.textContent = [promo, change.branch ? `${change.branch} only` : ''].filter(Boolean).join(' · ');
    item.appendChild(details);
    tr.insertCell().textContent = change.previousPromoTitle ? 'Promo changed' : (KIND[change.kind] || change.kind);
    ['cash', 'srp', 'twelveMonths'].forEach((field) => tr.appendChild(priceCell(change, field)));
  });
  const total = priceEvents.reduce((count, event) => count + event.changes.length, 0);
  $('pricesCount').textContent = `Showing ${shownPrices.length} of ${total} price change${total === 1 ? '' : 's'}`;
  updatePriceButtons();
}

function updatePriceButtons() {
  const shownSelected = shownPrices.filter(({ event, index }) => selectedPrices.has(priceKey(event.id, index))).length;
  $('deleteSelectedPrices').disabled = !shownSelected;
  $('deleteSelectedPrices').innerHTML = `<i class="bi bi-trash3"></i> Delete selected${shownSelected ? ` (${shownSelected})` : ''}`;
  $('deleteShownPrices').disabled = !shownPrices.length;
  $('deleteShownPrices').innerHTML = `<i class="bi bi-trash3-fill"></i> Delete all shown${shownPrices.length ? ` (${shownPrices.length})` : ''}`;
  $('pricesSelectAll').checked = Boolean(shownPrices.length) && shownSelected === shownPrices.length;
}

async function deletePrices(entries, button) {
  if (!entries.length) return;
  if (!confirm(`Delete ${entries.length} price change${entries.length === 1 ? '' : 's'}? They disappear from every laptop's Price changes list. Prices are not changed.`)) return;
  const next = await run(button, () => api.deletePriceChanges(entries.map(({ event, index }) => ({ eventId: event.id, index }))),
    `Deleted ${entries.length} price change${entries.length === 1 ? '' : 's'}`);
  if (!next) return;
  priceEvents = next;
  selectedPrices.clear();
  renderPriceRows();
}

function setPriceRange(range) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const local = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  if (range === 'all') {
    $('pricesFrom').value = '';
    $('pricesTo').value = '';
  } else {
    const from = new Date(start);
    const to = new Date(start);
    to.setHours(23, 59, 0, 0);
    if (range === 'yesterday') {
      from.setDate(from.getDate() - 1);
      to.setDate(to.getDate() - 1);
    } else if (range !== 'today') {
      from.setDate(from.getDate() - (Number(range) - 1));
    }
    $('pricesFrom').value = local(from);
    $('pricesTo').value = local(to);
  }
  document.querySelectorAll('#pricesQuick [data-range]').forEach((button) => button.classList.toggle('active', button.dataset.range === range));
  renderPriceRows();
}

document.querySelectorAll('#pricesQuick [data-range]').forEach((button) => button.addEventListener('click', () => setPriceRange(button.dataset.range)));
['pricesFrom', 'pricesTo'].forEach((id) => $(id).addEventListener('change', () => {
  document.querySelectorAll('#pricesQuick [data-range]').forEach((button) => button.classList.remove('active'));
  renderPriceRows();
}));
$('pricesSearch').addEventListener('input', renderPriceRows);
$('pricesSelectAll').addEventListener('change', (event) => {
  shownPrices.forEach(({ event: priceEvent, index }) => {
    if (event.target.checked) selectedPrices.add(priceKey(priceEvent.id, index));
    else selectedPrices.delete(priceKey(priceEvent.id, index));
  });
  renderPriceRows();
});
$('deleteSelectedPrices').addEventListener('click', (event) => deletePrices(
  shownPrices.filter(({ event: priceEvent, index }) => selectedPrices.has(priceKey(priceEvent.id, index))), event.currentTarget));
$('deleteShownPrices').addEventListener('click', (event) => deletePrices(shownPrices, event.currentTarget));
document.querySelector('#pricesQuick [data-range="all"]').classList.add('active');

$('backupNow').addEventListener('click', (event) => run(event.currentTarget, api.backupNow, 'Backup saved').then((next) => next && render(next)));
$('openBackups').addEventListener('click', (event) => run(event.currentTarget, api.openBackupsFolder));

// ---------- Events ----------

$('syncNow').addEventListener('click', () => run(null, api.syncNow));
$('clearPriceChanges').addEventListener('click', (event) => {
  if (!window.confirm('Clear the price-change history on every laptop?')) return;
  run(event.currentTarget, api.clearPriceChanges, 'Price-change history cleared').then((next) => next && render(next));
});
$('checkClientRelease').addEventListener('click', (event) => run(event.currentTarget, api.checkClientRelease).then((next) => next && render(next)));
$('checkServerUpdate').addEventListener('click', (event) => run(event.currentTarget, api.checkServerUpdate).then((next) => next && render(next)));
$('installServerUpdate').addEventListener('click', (event) => {
  if (!confirm('Restart the server and install the update now? SalesKit laptops lose the server for about 30 seconds.')) return;
  run(event.currentTarget, api.installServerUpdate).then((result) => {
    if (result && !result.ok) toast(result.error || 'The update is not ready yet.', true);
  });
});
$('chooseKey').addEventListener('click', (event) => run(event.currentTarget, api.chooseKey).then((next) => next && render(next)));
$('copyToken').addEventListener('click', (event) => run(event.currentTarget, api.copyToken, 'Token copied'));
$('copyClientConfig').addEventListener('click', (event) => run(event.currentTarget, () => api.copyClientConfig(), 'Client config copied'));
$('newToken').addEventListener('click', (event) => {
  if (!confirm('Create a new token? Every SalesKit client stops connecting until it is rebuilt with the new token.')) return;
  run(event.currentTarget, api.newToken, 'New token created').then((next) => next && render(next));
});

$('settingsForm').addEventListener('input', () => { settingsDirty = true; });
// The CSV folder only matters while branch stock comes from the CSV.
$('stockSource').addEventListener('change', (event) => { $('inventoryFolder').disabled = event.target.value === 'laptopdb'; });
$('settingsForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter;
  const next = await run(button, () => api.updateSettings({
    spreadsheetId: $('spreadsheetId').value,
    pricingSpreadsheetId: $('pricingSpreadsheetId').value,
    priceMatrixSpreadsheetId: $('priceMatrixSpreadsheetId').value,
    inventoryFolder: $('inventoryFolder').value,
    stockSource: $('stockSource').value,
    syncIntervalMinutes: Number($('syncInterval').value),
    port: Number($('port').value),
    autoStart: $('autoStart').checked,
    allowWithoutLogin: $('allowWithoutLogin').checked
  }), 'Settings saved');
  if (next) {
    settingsDirty = false;
    render(next);
  }
});

$('showRequests').addEventListener('change', (event) => {
  document.querySelectorAll('#logList .log-request').forEach((item) => { item.hidden = !event.target.checked; });
});

api.onState(render);
api.onLog(addLog);
api.onSyncProgress((progress) => {
  if (state) state.syncProgress = progress;
  renderProgress(progress);
});

// Keep "x min ago" texts fresh.
setInterval(() => {
  if (!state) return;
  renderSync();
  renderClientRelease();
}, 30 * 1000);

(async () => {
  render(await api.getState());
  (await api.getLogs()).forEach(addLog);
})();
