// PRICING MATRIX tab (server side): what each bundle (BUNDLE CODE, e.g. "BUND956") gives free, from GHZ PRICING
// MATRIX's SET OF BUNDLE2: one row per freebie, BUNDLE CODE / SET OF BUNDLE / CODE / FREE : / COST / WORTH / TTL COST /
// TTL WORTH. Only BUNDLE CODE, FREE and WORTH are fetched; the costs never are.

const SET_OF_BUNDLE_SHEET = 'SET OF BUNDLE2';
const headerKey = (value) => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const text = (value) => (value === null || value === undefined ? '' : String(value).replace(/\s+/g, ' ').trim());
// "BUND956", "bund 956 " → "BUND956"; "BUND1013 SET B" stays "BUND1013 SET B".
const codeKey = (value) => text(value).toUpperCase();

function columnLetters(index) {
  let letters = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
}

// The top rows → { headerRow, cols: { code, free, worth } } (worth: the WORTH column, not TTL WORTH).
function locateBundleSets(rows) {
  const headerRow = rows.findIndex((row) => (row || []).some((cell) => headerKey(cell) === 'BUNDLECODE'));
  if (headerRow === -1) throw new Error('the BUNDLE CODE header was not found');
  const heads = (rows[headerRow] || []).map(headerKey);
  const cols = { code: heads.indexOf('BUNDLECODE'), free: heads.findIndex((h) => h === 'FREE' || h === 'FREEBIES' || h === 'FREEBIE') };
  if (cols.free === -1) throw new Error('the FREE : header was not found');
  const worth = heads.indexOf('WORTH');
  if (worth !== -1) cols.worth = worth;
  return { headerRow, cols };
}

// The columns (as fetched) → rows { code, free, worth } in sheet order; blank lines and "-" are skipped, and the
// same freebie twice in one bundle is kept once.
function bundleSetRows(columns) {
  const length = Math.max(0, ...Object.values(columns).map((column) => column.length));
  const at = (name, r) => (columns[name] ? columns[name][r] : '');
  const rows = [];
  const seen = new Set();
  for (let r = 0; r < length; r += 1) {
    const code = codeKey(at('code', r));
    const free = text(at('free', r));
    if (!code || !free || /^(-+|N\/?A|NONE|#.*)$/i.test(free)) continue;
    const key = `${code}|${free.toUpperCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const worth = Number(String(at('worth', r) ?? '').replace(/[^\d.]/g, ''));
    rows.push({ code, free, worth: Number.isFinite(worth) && worth > 0 ? String(worth) : '' });
  }
  return rows;
}

async function readBundleSets(sheets, spreadsheetId) {
  const tab = `'${SET_OF_BUNDLE_SHEET.replace(/'/g, "''")}'`;
  const head = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${tab}!A1:Z6`, valueRenderOption: 'FORMATTED_VALUE' });
  const { headerRow, cols } = locateBundleSets(head.data.values || []);
  const names = Object.keys(cols);
  const startRow = headerRow + 2;
  const response = await sheets.spreadsheets.values.batchGet({
    spreadsheetId,
    ranges: names.map((name) => `${tab}!${columnLetters(cols[name])}${startRow}:${columnLetters(cols[name])}`),
    majorDimension: 'COLUMNS',
    valueRenderOption: 'UNFORMATTED_VALUE'
  });
  const columns = Object.fromEntries(names.map((name, i) => [name, (((response.data.valueRanges || [])[i] || {}).values || [[]])[0] || []]));
  return {
    collection: 'bundle_sets',
    columns: ['code', 'free', 'worth'],
    rows: bundleSetRows(columns).map((data, index) => ({ id: `item_${String(index + 1).padStart(5, '0')}`, data }))
  };
}

// The bundle_sets table → { 'BUND956': [{ name, worth }], ... } in sheet order.
function bundleSets(rows = []) {
  const out = {};
  for (const row of rows) {
    const code = codeKey(row.code);
    const name = text(row.free);
    if (!code || !name) continue;
    (out[code] = out[code] || []).push({ name, worth: Number(row.worth) || 0 });
  }
  return out;
}

module.exports = { SET_OF_BUNDLE_SHEET, readBundleSets, bundleSets, locateBundleSets, bundleSetRows };
