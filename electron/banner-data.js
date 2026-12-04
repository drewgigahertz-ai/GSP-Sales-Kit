// Banner page data (server side): reads the LAPTOP RAW, BANNER SPECS (LAPTOP DB when it has rows, see laptop-database.js), DB PHOTOS and NEW PRICING sheets,
// keeps only what a banner shows, and builds one entry per laptop for SalesKit.
// NEW PRICING is the basis of all pricing (Banner page, Reco Table and Sales Kit, and the price-change
// notifications); only the columns listed below are kept.

const BANNER_SHEETS = {
  banner_laptops: 'LAPTOP RAW',
  banner_specs: 'BANNER SPECS',
  banner_photos: 'DB PHOTOS',
  banner_prices: 'NEW PRICING'
};

// Shown under the banner, in this order: [title, NEW PRICING column, is a price].
// D-G are the "no bundle" prices, H-K the "with bundle" prices.
const PRICE_DETAILS = [
  ['CWB', 'H', true],
  ['3WB', 'I', true],
  ['HCB', 'K', true],
  ['CF', 'L', false],
  ['B1', 'M', true],
  ['B2', 'N', true],
  ['CNB', 'D', true],
  ['3NB', 'E', true],
  ['HCNB', 'G', true]
];

// NEW PRICING columns. The banner's CASH PRICE and 12 MOS. are the "with bundle" cash (H) and 12MOS banks (J);
// SRP (I) is shown with them in the price-change notice. TOTAL PROMO (R) picks the promo picture (DB PHOTOS).
const PRICE_COLUMNS = {
  branch: 'A',
  item: 'B',
  promoTitle: 'C',
  cash: 'H',
  srp: 'I',
  twelveMonths: 'J',
  promo: 'R',
  freebies: ['O', 'P', 'Q']
};

// Every payment term's price, no bundle and with bundle (the Quotation's Payment term dropdown). D–G and H–K are in
// NEW PRICING too; the others (S–AD) only come from NEW PRICING MATRIX V3 (price-matrix.js TERM_COLUMNS).
const TERM_PRICE_COLUMNS = {
  noBundle: { cash: 'D', m3: 'E', m6: 'S', m9: 'T', m12: 'F', m24: 'U', hc: 'G', m18: 'V', bdo24: 'W', m24b: 'X' },
  withBundle: { cash: 'H', m3: 'I', m6: 'Y', m9: 'Z', m12: 'J', m24: 'AA', hc: 'K', m18: 'AB', bdo24: 'AC', m24b: 'AD' }
};

const { promoKey } = require('./promo-icons');
const { clearanceByItem } = require('./ageing-monitoring');

// 'A' → 0, 'CG' → 84.
function columnIndex(letters) {
  return [...letters].reduce((index, letter) => index * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

function detailColumn(title) {
  return `detail_${title.toLowerCase()}`;
}

const SPEC_GUIDES = ['PROCESSOR', 'STORAGE', 'GRAPHICS', 'RESOLUTION', 'MEMORY', 'OS'];

// NEW PRICING: the header row (the one with ITEM DESCRIPTION, row 3 today) is followed by the items. Brand rows
// ("ACER") and rows without a price are skipped.
const PRICE_HEADER_SEARCH_ROWS = 10;

// Google Sheets day number (days since 1899-12-30) for a date cell (a number, or M/D/YYYY text); null if blank.
const SHEETS_EPOCH_MS = Date.UTC(1899, 11, 30);
function sheetDay(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.floor(value);
  const raw = String(value ?? '').trim();
  if (/^\d+(\.\d+)?$/.test(raw)) return Math.floor(Number(raw));
  const match = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!match) return null;
  return Math.round((Date.UTC(Number(match[3]), Number(match[1]) - 1, Number(match[2])) - SHEETS_EPOCH_MS) / 864e5);
}

function todayDay(now = new Date()) {
  return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - SHEETS_EPOCH_MS) / 864e5);
}

function branchList(value) {
  return [...new Set(text(value).split(',').map((branch) => branch.trim().replace(/\s+/g, ' ').toUpperCase())
    .filter((branch) => branch && !branch.startsWith('#')))];
}

function text(value) {
  const result = value === null || value === undefined ? '' : String(value).trim();
  return result.startsWith('#N/A') || result.startsWith('#REF!') || result === 'undefined' || result === 'null' ? '' : result;
}

// Item codes and picture names are matched without regard to case, spacing or line breaks.
function matchKey(value) {
  return text(value).normalize('NFKC').replace(/ /g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}

function header(value) {
  return text(value).replace(/\s+/g, ' ').toUpperCase();
}

function number(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(/[₱,\s]/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function collection(name, columns, rows) {
  return {
    collection: name,
    columns,
    rows: rows.map((data, index) => ({ id: `item_${String(index + 1).padStart(4, '0')}`, data }))
  };
}

function laptopsCollection(values) {
  const headers = (values[0] || []).map(header);
  const at = (row, name) => text(row[headers.indexOf(name)]);
  const rows = values.slice(1).flatMap((row) => {
    const itemCode = at(row, 'ITEMCODE').replace(/\s+/g, ' ');
    if (!itemCode || !(at(row, 'BRAND') || at(row, 'MODEL') || at(row, 'PART NUMBER'))) return [];
    return [{
      item_code: itemCode,
      brand: at(row, 'BRAND'),
      brand_pic: at(row, 'BRAND PIC'),
      model: at(row, 'MODEL'),
      part_number: at(row, 'PART NUMBER'),
      brand_model: at(row, 'BRAND AND MODEL'),
      // Optional: the laptop's segment (banner colour). Without it, RECO TABLE's TARGET MARKET is used.
      segment: at(row, 'SEGMENT'),
      ...Object.fromEntries([1, 2, 3, 4].flatMap((n) => [
        [`uksp${n}`, at(row, `UKSP ${n} NAME`)],
        [`uksp${n}_pic`, at(row, `UKSP ${n} PIC`)]
      ]))
    }];
  });
  return collection('banner_laptops', ['item_code', 'brand', 'brand_pic', 'model', 'part_number', 'brand_model', 'segment',
    'uksp1', 'uksp1_pic', 'uksp2', 'uksp2_pic', 'uksp3', 'uksp3_pic', 'uksp4', 'uksp4_pic'], rows);
}

function specsCollection(values) {
  const headers = (values[0] || []).map(header);
  const itemIndex = headers.indexOf('ITEM CODE');
  const guideIndex = headers.indexOf('GUIDE:');
  const valueIndex = headers.indexOf('SPECS:');
  const rows = values.slice(1).flatMap((row) => {
    const itemCode = text(row[itemIndex]).replace(/\s+/g, ' ');
    const guide = text(row[guideIndex]).replace(/:$/, '').toUpperCase();
    const value = text(row[valueIndex]);
    return itemCode && guide && value ? [{ item_code: itemCode, guide, value }] : [];
  });
  return collection('banner_specs', ['item_code', 'guide', 'value'], rows);
}

// DB PHOTOS has three name/picture pairs side by side: spec pictures (SPECS → PH IMG), brand logos
// (BRAND → PH IMG 2) and promo pictures (PROMO → PROMO IMG), plus a single/double layout marker.
function photosCollection(values) {
  const headers = (values[0] || []).map(header);
  const body = values.slice(1);
  const pairs = [
    ['spec', headers.indexOf('SPECS'), headers.indexOf('PH IMG')],
    ['brand', headers.indexOf('BRAND'), headers.indexOf('PH IMG 2')],
    ['promo', headers.indexOf('PROMO'), headers.indexOf('PROMO IMG')]
  ];
  const triggerIndex = Array.from({ length: Math.max(0, ...body.map((row) => row.length)) }, (_, index) => index)
    .find((index) => body.some((row) => /^(single|double)$/i.test(text(row[index])))
      && body.every((row) => !text(row[index]) || /^(single|double)$/i.test(text(row[index])))) ?? -1;
  const seen = new Set();
  const rows = [];
  for (const row of body) {
    for (const [kind, nameIndex, linkIndex] of pairs) {
      if (nameIndex < 0) continue;
      const name = text(row[nameIndex]);
      const key = `${kind}|${matchKey(name)}`;
      if (!name || seen.has(key)) continue;
      seen.add(key);
      rows.push({
        kind,
        name,
        link: linkIndex >= 0 ? text(row[linkIndex]) : '',
        trigger: kind === 'promo' && triggerIndex >= 0 ? text(row[triggerIndex]).toLowerCase() : ''
      });
    }
  }
  return collection('banner_photos', ['kind', 'name', 'link', 'trigger'], rows);
}

// Every priced row is kept, with its branches (column A: one or more, comma-separated; blank = every branch);
// which one applies is decided when the banner data is built.
// { noBundle: { cash, m3, … }, withBundle: { … }, bundleWorth } as JSON, with only the terms that have a price.
function termPrices(row, at) {
  const result = {};
  for (const [group, columns] of Object.entries(TERM_PRICE_COLUMNS)) {
    const prices = {};
    for (const [term, letters] of Object.entries(columns)) {
      const value = number(at(row, letters));
      if (value !== null) prices[term] = value;
    }
    if (Object.keys(prices).length) result[group] = prices;
  }
  const worth = number(at(row, 'N'));
  if (worth !== null) result.bundleWorth = worth;
  return JSON.stringify(result);
}

function pricesCollection(values) {
  const headerRow = values.slice(0, PRICE_HEADER_SEARCH_ROWS)
    .findIndex((row) => (row || []).some((cell) => header(cell) === 'ITEM DESCRIPTION'));
  const at = (row, letters) => row[columnIndex(letters)];
  const rows = [];
  for (const row of values.slice(headerRow + 1)) {
    const itemCode = text(at(row, PRICE_COLUMNS.item)).replace(/\s+/g, ' ');
    const cash = number(at(row, PRICE_COLUMNS.cash));
    const twelveMonths = number(at(row, PRICE_COLUMNS.twelveMonths));
    if (!itemCode || (cash === null && twelveMonths === null)) continue;
    const srp = number(at(row, PRICE_COLUMNS.srp));
    rows.push({
      item_code: itemCode,
      branch: branchList(at(row, PRICE_COLUMNS.branch)).join(', '),
      promo_title: text(at(row, PRICE_COLUMNS.promoTitle)).replace(/\s+/g, ' '),
      promo: text(at(row, PRICE_COLUMNS.promo)),
      freebies: JSON.stringify(PRICE_COLUMNS.freebies.map((letters) => text(at(row, letters))).filter(Boolean)),
      // NEW PRICING has no promo dates; the columns stay so dated rows keep working if they are added.
      start: '',
      end: '',
      cash: cash === null ? '' : String(cash),
      srp: srp === null ? '' : String(srp),
      twelve_months: twelveMonths === null ? '' : String(twelveMonths),
      terms: termPrices(row, at),
      ...Object.fromEntries(PRICE_DETAILS.map(([title, letters]) => [detailColumn(title), text(at(row, letters))]))
    });
  }
  return collection('banner_prices', ['item_code', 'branch', 'promo_title', 'promo', 'freebies', 'start', 'end', 'cash', 'srp', 'twelve_months', 'terms',
    ...PRICE_DETAILS.map(([title]) => detailColumn(title))], rows);
}

const NORMALIZERS = {
  banner_laptops: laptopsCollection,
  banner_specs: specsCollection,
  banner_photos: photosCollection,
  banner_prices: pricesCollection
};

// valuesBySheet: { 'LAPTOP RAW': [[...]], ... } → collections for database.replaceSheetsData.
function normalizeBannerSheets(valuesBySheet) {
  const result = {};
  for (const [name, sheetName] of Object.entries(BANNER_SHEETS)) {
    if (valuesBySheet[sheetName]) result[name] = NORMALIZERS[name](valuesBySheet[sheetName]);
  }
  return result;
}

// Banner colour by segment: LAPTOP RAW SEGMENT or RECO TABLE TARGET MARKET → one of these keys ('' = default blue).
function segmentKey(value) {
  const name = text(value).toUpperCase();
  if (/PRODUCTIV/.test(name)) return 'productivity';
  if (/PERFORM/.test(name)) return 'performance';
  if (/ENTRY/.test(name)) return 'entry';
  if (/AAA/.test(name)) return 'aaa';
  if (/CASUAL/.test(name)) return 'casual';
  return '';
}

// rows: { laptops, specs, photos, prices, ageing, reco } from the banner tables (reco: RECO TABLE rows). imageUrl turns a Drive link into an
// image address. now: the day whose promos apply.
// "ACER - AGEING PROMO", "AGING PROMO".
const AGEING_PROMO = /\bag(e)?ing\b/i;

function buildBannerData(rows, imageUrl = (value) => value, now = new Date()) {
  const photos = new Map();
  for (const photo of rows.photos || []) {
    const key = `${photo.kind}|${matchKey(photo.name)}`;
    if (!photos.has(key)) photos.set(key, photo);
  }
  const photo = (kind, name) => (name ? photos.get(`${kind}|${matchKey(name)}`) : null) || null;
  const picture = (link, kind, name) => imageUrl(text(link) || (photo(kind, name) || {}).link || '') || '';

  const specsByItem = new Map();
  for (const spec of rows.specs || []) {
    const key = matchKey(spec.item_code);
    if (!specsByItem.has(key)) specsByItem.set(key, {});
    const specs = specsByItem.get(key);
    if (SPEC_GUIDES.includes(spec.guide) && !specs[spec.guide]) specs[spec.guide] = spec.value;
  }
  // Ready-made ageing banner per item code (AGEING BANNER sheet), shown instead of the generated banner.
  const ageingByItem = new Map((rows.ageing || []).map((row) => [matchKey(row.item_code), row.banner]));
  // Clearance banner details per item code (AGEING BANNER MONITORING, see ageing-monitoring.js), drawn by the Banner page.
  const clearanceByKey = new Map([...clearanceByItem(rows.ageingMonitoring || [], imageUrl)].map(([key, value]) => [matchKey(key), value]));
  // LAST UNIT rows per item code (same fields as the clearance details, stock from its INV column).
  const lastUnitByKey = new Map([...clearanceByItem(rows.lastUnit || [], imageUrl)].map(([key, value]) => [matchKey(key), value]));
  // The red Last unit sale banner's details for a laptop in LAST UNIT with INV above 0, or with an AGEING promo
  // (lastUnit: its LAST UNIT row). Every laptop in LAST UNIT gets it except one with INV 0 (a blank INV counts as in). Each figure comes from
  // LAST UNIT when it has it, else AGEING BANNER MONITORING, else the laptop's regular price (BEFORE: its SRP).
  const inLastUnit = (lastUnit) => Boolean(lastUnit && (!lastUnit.hasStock || lastUnit.stock > 0));
  const redBannerFor = (key, lastUnit, regular, ageingPromo) => {
    if (lastUnit ? !inLastUnit(lastUnit) : !ageingPromo) return null;
    const pick = (field) => (lastUnit && lastUnit[field]) || (clearanceByKey.get(key) || {})[field] || 0;
    const cash = pick('cash') || number(regular && regular.cash) || 0;
    let before = pick('before');
    const srp = number(regular && regular.srp) || 0;
    if (!before && srp > cash) before = srp;
    let freebies = lastUnit && lastUnit.freebies.length ? lastUnit.freebies : (clearanceByKey.get(key) || {}).freebies || [];
    // Neither sheet lists a freebie but the laptop's regular promo (NEW PRICING) is a Mix & Match: that promo is
    // its bundle, shown with the Mix & Match picture.
    if (!freebies.length && regular && MIX_MATCH.test(`${text(regular.promo_title)} ${text(regular.promo)}`)) {
      const label = text(regular.promo_title) || text(regular.promo);
      const row = promoPicture(regular.promo) || promoPicture(regular.promo_title) || mixMatchRow;
      freebies = [{ label, picture: row ? imageUrl(text(row.link)) : '' }];
    }
    return { cash, before, save: pick('save') || (cash > 0 && before > cash ? before - cash : 0), worth: pick('worth'), stock: lastUnit ? lastUnit.stock : 0, freebies };
  };
  // RECO TABLE: a laptop listed under several target markets takes the one it appears in most often
  // (the first listed on a tie).
  // A laptop can be in different segments at different branches: segmentByBranch keeps each branch's
  // (BR) target market, which the Banner page follows when that branch is picked.
  const recoSegments = new Map();
  const branchSegments = new Map();
  for (const row of rows.reco || []) {
    const key = matchKey(row['ITEM DESCRIPTION']);
    const segment = segmentKey(row['TARGET MARKET']);
    if (!key || !segment) continue;
    if (!recoSegments.has(key)) recoSegments.set(key, new Map());
    const counts = recoSegments.get(key);
    counts.set(segment, (counts.get(segment) || 0) + 1);
    const branch = text(row.BR).toUpperCase();
    if (!branch) continue;
    if (!branchSegments.has(key)) branchSegments.set(key, {});
    const byBranch = branchSegments.get(key);
    if (!byBranch[branch]) byBranch[branch] = segment;
  }
  const segmentOf = (laptop, key) => segmentKey(laptop.segment)
    || [...(recoSegments.get(key) || new Map())].reduce((best, entry) => (!best || entry[1] > best[1] ? entry : best), null)?.[0]
    || '';

  // One price per laptop, and per branch + laptop: rows outside their promo dates are left out; then a row
  // with dates beats one without, a later start date beats an earlier one, and otherwise the upper row wins.
  const today = todayDay(now);
  const regularPrices = new Map();
  const branchPrices = new Map();
  const choose = (chosen, key, candidate) => {
    const current = chosen.get(key);
    const better = !current
      || (candidate.dated !== current.dated ? candidate.dated : candidate.start > current.start);
    if (better) chosen.set(key, candidate);
  };
  // Every row per laptop, in sheet order, for the Banner page's promo title dropdown.
  const pricesByItem = new Map();
  for (const price of rows.prices || []) {
    const key = matchKey(price.item_code);
    if (!pricesByItem.has(key)) pricesByItem.set(key, []);
    pricesByItem.get(key).push(price);
    const start = price.start === '' || price.start === undefined ? null : Number(price.start);
    const end = price.end === '' || price.end === undefined ? null : Number(price.end);
    if (end !== null && today > end) continue;
    if (start !== null && today < start) continue;
    const candidate = { price, dated: start !== null || end !== null, start: start ?? -Infinity };
    const branches = branchList(price.branch);
    if (!branches.length) choose(regularPrices, key, candidate);
    for (const branch of branches) choose(branchPrices, `${branch}|${key}`, candidate);
  }

  // Promo pictures: by TOTAL PROMO (promo title + freebies): PROMO IMAGES first (rows.promoIcons, see
  // promo-icons.js), else DB PHOTOS. Without a picture for the whole combination, the promo title's and each freebie's
  // own pictures are shown side by side. A blank promo means "NO PROMO", which has its own picture in DB PHOTOS; a
  // promo with none of these also shows the NO PROMO picture.
  // Only a web address is a picture: a file name left in the link cell would show as a broken image.
  const isPictureLink = (value) => /^(https?:|data:image\/)/i.test(text(value));
  const promoIcons = new Map();
  for (const row of rows.promoIcons || []) {
    const iconKey = promoKey(row.name);
    if (iconKey && isPictureLink(row.link) && !promoIcons.has(iconKey)) promoIcons.set(iconKey, row);
  }
  const promoPicture = (name) => {
    if (!text(name)) return null;
    const row = photo('promo', name);
    return promoIcons.get(promoKey(name)) || (row && isPictureLink(row.link) ? row : null);
  };
  // A freebie that is a Mix & Match bundle (not one item) has no PERIPHEALS picture: the clearance and Last unit
  // banners show the MIX & MATCH promo picture instead (PROMO IMAGES, the shortest promo with MIX & MATCH in it, so
  // "MIX & MATCH PROMO" before "MIX & MATCH PROMO + …"; else DB PHOTOS' MIX & MATCH PROMO).
  const MIX_MATCH = /\bMIX\s*(&|AND|N|'N')\s*MATCH\b/i;
  const mixMatchRow = [...promoIcons.entries()].filter(([iconKey]) => /MIX(AND|N)?MATCH/.test(iconKey))
    .sort((a, b) => a[0].length - b[0].length).map(([, row]) => row)[0]
    || [photo('promo', 'MIX & MATCH PROMO'), photo('promo', 'MIX & MATCH')].find((row) => row && isPictureLink(row.link));
  if (mixMatchRow) {
    for (const details of [...clearanceByKey.values(), ...lastUnitByKey.values()]) {
      for (const freebie of details.freebies) {
        if (!freebie.picture && MIX_MATCH.test(freebie.label)) freebie.picture = imageUrl(text(mixMatchRow.link));
      }
    }
  }
  const freebiesOf = (price) => {
    try {
      const list = JSON.parse(price.freebies || '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  };
  // The pictures for a price row, in the order they are shown; the same picture is shown once.
  const promoPictures = (price) => {
    const whole = promoPicture(price.promo);
    if (whole) return [whole];
    const title = promoKey(price.promo_title) === 'NOPROMO' ? '' : price.promo_title;
    const links = new Set();
    const parts = [title, ...freebiesOf(price)].map(promoPicture).filter((row) => {
      if (!row || links.has(row.link)) return false;
      links.add(row.link);
      return true;
    });
    if (parts.length) return parts;
    const none = promoPicture('NO PROMO');
    return none ? [none] : [];
  };
  // An AGEING promo (e.g. "ACER - AGEING PROMO") is sold with its clearance banner only (AGEING BANNER).
  const priceView = (price) => {
    if (!price) {
      return {
        cash: null, srp: null, twelveMonths: null, hasPrice: false, promo: null, ageingPromo: false, ageingOnly: false,
        priceDetails: PRICE_DETAILS.map(([title, , isPrice]) => ({ title, value: isPrice ? null : '', isPrice }))
      };
    }
    const pictures = promoPictures(price);
    const [match] = pictures;
    const ageingPromo = AGEING_PROMO.test(text(price.promo));
    return {
      cash: number(price.cash),
      srp: number(price.srp),
      twelveMonths: number(price.twelve_months),
      // Every payment term's price (see termPrices); {} from data saved before the terms were read.
      terms: (() => { try { return JSON.parse(price.terms || '{}') || {}; } catch { return {}; } })(),
      hasPrice: true,
      promo: match
        ? {
          name: match.name,
          picture: imageUrl(match.link),
          trigger: match.trigger || '',
          pictures: pictures.map((row) => ({ name: row.name, picture: imageUrl(row.link) }))
        }
        : { name: text(price.promo) || 'NO PROMO', picture: '', trigger: '', pictures: [] },
      ageingPromo,
      // Clearance banner only (no generated banner, no switch).
      ageingOnly: ageingPromo,
      // { title, value, isPrice } for the strip under the banner.
      priceDetails: PRICE_DETAILS.map(([title, , isPrice]) => {
        const raw = text(price[detailColumn(title)]);
        return { title, value: isPrice ? number(raw) : raw, isPrice };
      })
    };
  };
  const branchesWithPrices = new Set();
  const dayLabel = (day) => new Date(SHEETS_EPOCH_MS + Number(day) * 864e5)
    .toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  // { title, branch, dates, ...prices } for each of the laptop's NEW PRICING rows (any branch, any date).
  const promoRow = (price) => {
    const dates = [price.start, price.end].map((day) => (day === '' || day === undefined || day === null ? '' : dayLabel(day)));
    return {
      title: text(price.promo_title) || 'NO PROMO',
      branch: branchList(price.branch).join(', '),
      dates: dates[0] || dates[1] ? `${dates[0] || '…'} – ${dates[1] || '…'}` : '',
      ...priceView(price)
    };
  };

  const seen = new Set();
  const items = [];
  for (const laptop of rows.laptops || []) {
    const key = matchKey(laptop.item_code);
    if (seen.has(key)) continue;
    seen.add(key);
    // Branch promos (SPECIFIC BRANCH) for this laptop: { ALB: { cash, twelveMonths, promo, ... } }.
    const byBranch = {};
    for (const [branchKey, candidate] of branchPrices) {
      const [branch, itemKey] = branchKey.split('|');
      if (itemKey !== key) continue;
      byBranch[branch] = priceView(candidate.price);
      branchesWithPrices.add(branch);
    }
    const regular = (regularPrices.get(key) || {}).price;
    const lastUnit = lastUnitByKey.get(key) || null;
    const anyAgeingPromo = [regular, ...Object.values(byBranch)].some((price) => price && (price.ageingPromo || AGEING_PROMO.test(text(price.promo))));
    items.push({
      itemCode: laptop.item_code,
      brand: laptop.brand,
      brandModel: laptop.brand_model || [laptop.brand, laptop.model].filter(Boolean).join(' '),
      partNumber: laptop.part_number,
      segment: segmentOf(laptop, key),
      segmentByBranch: branchSegments.get(key) || {},
      brandPicture: picture(laptop.brand_pic, 'brand', laptop.brand),
      specs: specsByItem.get(key) || {},
      // Regular price (all branches); SalesKit 1.0.11 and older only know these fields.
      ...priceView((regularPrices.get(key) || {}).price),
      branchPrices: byBranch,
      promoRows: (pricesByItem.get(key) || []).map(promoRow),
      ageingBanner: ageingByItem.has(key) ? imageUrl(text(ageingByItem.get(key))) : '',
      clearance: clearanceByKey.get(key) || null,
      // Red Last unit sale banner: shown for a laptop in LAST UNIT (any INV but 0), and for an AGEING promo.
      lastUnit: inLastUnit(lastUnit),
      redBanner: redBannerFor(key, lastUnit, regular, anyAgeingPromo),
      features: [1, 2, 3, 4]
        .map((n) => ({ name: text(laptop[`uksp${n}`]), picture: picture(laptop[`uksp${n}_pic`], 'spec', laptop[`uksp${n}`]) }))
        .filter((feature) => feature.name)
    });
  }
  // Laptops with an ageing banner but not in LAPTOP RAW: listed with the ageing banner only.
  for (const row of rows.ageing || []) {
    const key = matchKey(row.item_code);
    if (seen.has(key) || !text(row.banner)) continue;
    seen.add(key);
    items.push({
      itemCode: text(row.item_code),
      brand: '',
      brandModel: text(row.item_code),
      partNumber: '',
      brandPicture: '',
      specs: {},
      cash: null,
      twelveMonths: null,
      hasPrice: false,
      priceDetails: [],
      promo: null,
      ageingBanner: imageUrl(text(row.banner)),
      clearance: clearanceByKey.get(key) || null,
      ageingOnly: true,
      features: []
    });
  }
  // Laptops in LAST UNIT (INV not 0) but not in LAPTOP RAW: listed with the red Last unit sale banner only.
  for (const row of rows.lastUnit || []) {
    const key = matchKey(row.item_code);
    const lastUnit = lastUnitByKey.get(key);
    if (!key || seen.has(key) || !inLastUnit(lastUnit)) continue;
    seen.add(key);
    const regular = (regularPrices.get(key) || {}).price;
    items.push({
      itemCode: text(row.item_code),
      brand: '',
      brandModel: text(row.item_code),
      partNumber: '',
      brandPicture: '',
      specs: {},
      cash: null,
      twelveMonths: null,
      hasPrice: false,
      priceDetails: [],
      promo: null,
      ageingBanner: '',
      clearance: clearanceByKey.get(key) || null,
      lastUnit: true,
      redBanner: redBannerFor(key, lastUnit, regular, false),
      ageingOnly: true,
      features: []
    });
  }
  items.sort((a, b) => a.itemCode.localeCompare(b.itemCode));

  // Prices and brand logo of other laptops (rows.extraPriceItems: { item, brand } from the Flyers page's LAPTOP
  // DATABASE) that are not in LAPTOP RAW, by matchKey; the Banner page does not list them.
  const extraPrices = {};
  for (const { item: itemCode, brand } of rows.extraPriceItems || []) {
    const key = matchKey(itemCode);
    if (!key || seen.has(key) || extraPrices[key] || !pricesByItem.has(key)) continue;
    const byBranch = {};
    for (const [branchKey, candidate] of branchPrices) {
      const [branch, itemKey] = branchKey.split('|');
      if (itemKey === key) byBranch[branch] = priceView(candidate.price);
    }
    extraPrices[key] = {
      brandPicture: picture('', 'brand', brand),
      ...priceView((regularPrices.get(key) || {}).price),
      branchPrices: byBranch,
      promoRows: pricesByItem.get(key).map(promoRow)
    };
  }
  return { items, branches: [...branchesWithPrices].sort(), extraPrices };
}

module.exports = { BANNER_SHEETS, normalizeBannerSheets, buildBannerData, matchKey, pricesCollection };
