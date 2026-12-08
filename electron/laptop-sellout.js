// LAPTOP DSI tab (server side): laptop sellout per branch and day, from the Sales Tools spreadsheet's DB sheet A–E:
// A: type (SELLOUT), B: ITEM DESCRIPTION, C: BRANCH, D: IN STOCKS (units sold), E: DATE (M/D/YYYY). Only SELLOUT
// rows of laptops ("LAP-…") are kept, added up per laptop, branch and day; a demo unit ("LAP-… - DEMO") counts as
// its laptop, as in the inventory CSV (inventory-csv.js). Row 1 is the header.
const { itemKey } = require('./inventory-csv');

const SELLOUT_SHEET = 'DB';
const SELLOUT_RANGE = 'A2:E';

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

// "11/30/2026" (or a sheet date number) → '2026-11-30'; '' when it is not a date.
function isoDay(value) {
  if (typeof value === 'number' && value > 20000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const text = clean(value);
  let m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  m = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

// Sheet values (A2:E) → the laptop_sellout collection: one row per laptop, branch and day.
function selloutCollection(values = []) {
  const totals = new Map();
  for (const row of values) {
    if (clean(row[0]).toUpperCase() !== 'SELLOUT') continue;
    const item = clean(row[1]);
    if (!/^LAP\s*-/i.test(item)) continue;
    const branch = clean(row[2]).toUpperCase();
    const date = isoDay(row[4]);
    const units = Math.round(Number(String(row[3] ?? '').replace(/[^\d.-]/g, '')) || 0);
    if (!branch || !date || !units) continue;
    const key = itemKey(item);
    const id = `${key}|${branch}|${date}`;
    const entry = totals.get(id) || { item_key: key, item: item.replace(/\s*-\s*(DEMO|D)$/i, ''), branch, date, qty: 0 };
    entry.qty += units;
    totals.set(id, entry);
  }
  const rows = [...totals.values()]
    .sort((a, b) => a.date.localeCompare(b.date) || a.branch.localeCompare(b.branch) || a.item_key.localeCompare(b.item_key))
    .map((data, index) => ({ id: `item_${String(index + 1).padStart(6, '0')}`, data: { ...data, qty: String(data.qty) } }));
  return { collection: 'laptop_sellout', columns: ['item_key', 'item', 'branch', 'date', 'qty'], rows };
}

// laptop_sellout rows → [[itemKey, BRANCH, 'YYYY-MM-DD', units], ...] and each laptop's name by its key (for the app).
function laptopSellout(rows = []) {
  const sellout = [];
  const names = {};
  for (const row of rows) {
    const key = clean(row.item_key);
    const units = Number(row.qty) || 0;
    if (!key || !row.branch || !row.date || !units) continue;
    sellout.push([key, row.branch, row.date, units]);
    if (!names[key]) names[key] = clean(row.item);
  }
  return { sellout, names };
}

module.exports = { SELLOUT_SHEET, SELLOUT_RANGE, isoDay, selloutCollection, laptopSellout };
