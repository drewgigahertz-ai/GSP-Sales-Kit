const SHEETS = [
  'SPECS',
  'Criteria Segment-Application',
  'DV TRANSPOSED',
  'UKSP TRANSPOSED',
  'UKSP Banner',
  'RECO TABLE',
  'LOGO'
];
// Sheets whose repeated headers are separate columns (see normalizeSheetValues).
const KEEP_REPEATED_HEADERS = new Set(['SPECS']);
// Sheets whose first header cell is left blank in the spreadsheet.
const FIRST_COLUMN_HEADERS = {};
const DEFAULT_SPREADSHEET_ID = '1qACk3I6yMwmIYauQFlcM3yryRcyIrx3bLYqmJZ2wVFE';
// NEW PRICING lives in its own spreadsheet ("GST PRICING"), which is much faster to read than the main one.
const DEFAULT_PRICING_SPREADSHEET_ID = '1lUYiVdyuYMBZ0t3m0tkwxb35-2yyojI9Azu6CKJtuw0';
// A Google request that takes longer fails (the sync is then retried on schedule) instead of waiting forever,
// which happens while a slow spreadsheet is still recalculating its formulas.
const REQUEST_TIMEOUT_MS = 3 * 60 * 1000;
const { BANNER_SHEETS, normalizeBannerSheets } = require('./banner-data');
const { FEATURES_BANNER_SHEET, featuresBannerCollection } = require('./feature-banners');
const { AGEING_BANNER_SHEET, AGEING_BANNER_RANGE, ageingBannerCollection } = require('./ageing-banners');
const { USABILITY_SHEET, USABILITY_DV_SHEET, USABILITY_DV_RANGE, usabilityCollection, isUsabilityHeader } = require('./app-usability');
const { BRANCH_DETAILS_RANGE, branchDetailsCollection } = require('./branch-details');
const { RECO_DB_SHEET, RECO_DB_RANGE, recoDbCollection } = require('./reco-db');
const { SELLOUT_RANGE, selloutCollection } = require('./laptop-sellout');
const { readPriceMatrix } = require('./price-matrix');
const { PROMO_IMAGES_SHEET, readPromoIcons } = require('./promo-icons');
const { BRANCH_QR_SHEET, BRANCH_QR_RANGE, branchQrCollection } = require('./branch-qr');
const { readAgeingMonitoring, readLastUnit, lastUnitCollection } = require('./ageing-monitoring');
const { readOtherPrices } = require('./other-prices');
const { readPricingExtras } = require('./pricing-extras');
const { readBundleSets, SET_OF_BUNDLE_SHEET } = require('./bundle-sets');
const { NON_LAPTOP_KSP_SHEET, readNonLaptopKsp } = require('./non-laptop-ksp');
const {
  LAPTOP_DATABASE_SHEET, LAPTOP_DATABASE_RANGE, UKSP_ICON_SHEET, UKSP_ICON_RANGE,
  parseLaptopDb, laptopDatabaseCollection, bannerSpecsCollection, bannerLaptopsCollection
} = require('./laptop-database');

function collectionName(sheetName) {
  return sheetName.toLowerCase().trim().replace(/[\/\s]+/g, '_');
}

function normalizeSheetValues(sheetName, values = []) {
  if (!values.length) return { collection: collectionName(sheetName), columns: [], rows: [] };
  const firstColumnHeader = FIRST_COLUMN_HEADERS[sheetName];
  if (firstColumnHeader && !String(values[0][0] ?? '').trim()) {
    values = [[firstColumnHeader, ...values[0].slice(1)], ...values.slice(1)];
  }

  // Database column names ignore case, so a header used twice would clash and fail the whole sync; the first
  // one is kept. In SPECS the same header again is real data (STORAGE, MEMORY and RESOLUTION are specs in
  // H-J and ranks in O-Q), so there it is kept as "STORAGE (2)", "STORAGE (3)", ...
  const firstSpelling = new Map();
  const repeats = new Map();
  const taken = new Set();
  const columns = [];
  const headerIndexes = [];
  values[0].forEach((value, index) => {
    const column = String(value ?? '').trim();
    if (!column) return;
    const key = column.toLowerCase();
    let name = column;
    if (firstSpelling.has(key)) {
      if (!KEEP_REPEATED_HEADERS.has(sheetName) || firstSpelling.get(key) !== column) return;
      const count = (repeats.get(key) || 1) + 1;
      repeats.set(key, count);
      name = `${column} (${count})`;
      if (taken.has(name.toLowerCase())) return;
    } else {
      firstSpelling.set(key, column);
    }
    taken.add(name.toLowerCase());
    columns.push(name);
    headerIndexes.push(index);
  });
  const rows = values.slice(1).flatMap((cells, index) => {
    const data = Object.fromEntries(columns.map((column, columnIndex) => [
      column,
      cells[headerIndexes[columnIndex]] ?? ''
    ]));
    if (!Object.values(data).some((value) => value !== '' && value !== null)) return [];

    return [{
      id: `item_${String(index + 2).padStart(4, '0')}`,
      data
    }];
  });

  return { collection: collectionName(sheetName), columns, rows };
}

// priceMatrixSpreadsheetId (optional): the spreadsheet with NEW PRICING MATRIX V3, where prices are edited; read for
// all prices (see price-matrix.js). pricingSpreadsheetId (optional): where the NEW PRICING tab is read from when the
// matrix is not set or cannot be read; the main spreadsheet is used when it is empty or has no such tab.
// onProgress also gets { phase: 'price-source', source: 'matrix' | 'new-pricing', error } once per sync.
async function fetchSpreadsheetData({ credentialsPath, spreadsheetId = DEFAULT_SPREADSHEET_ID, pricingSpreadsheetId = '', priceMatrixSpreadsheetId = '' }, onProgress = () => {}) {
  if (!credentialsPath) throw new Error('Set GOOGLE_APPLICATION_CREDENTIALS to a Sheets API service-account JSON file.');
  if (!spreadsheetId) throw new Error('Set SALESKIT_SPREADSHEET_ID to the source spreadsheet ID.');

  const { google } = require('googleapis');
  const auth = new google.auth.GoogleAuth({
    keyFile: credentialsPath,
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly']
  });
  const sheets = google.sheets({ version: 'v4', auth, timeout: REQUEST_TIMEOUT_MS });
  const result = {};

  for (let index = 0; index < SHEETS.length; index++) {
    const sheetName = SHEETS[index];
    const quotedName = `'${sheetName.replace(/'/g, "''")}'`;
    if (sheetName === 'LOGO') {
      const response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `${quotedName}!A2:C2`,
        valueRenderOption: 'FORMULA',
        dateTimeRenderOption: 'FORMATTED_STRING'
      });
      // A2: application (window) logo, B2: header logo, C2: logo on the Banner page.
      const [applicationLogo = '', headerLogo = '', bannerLogo = ''] = response.data.values?.[0] || [];
      const resolveImageFormula = (value) => {
        const formula = String(value || '').trim();
        const match = formula.match(/^=(?:IMAGE|HYPERLINK)\s*\(\s*"([^"]+)"/i);
        return match ? match[1] : formula;
      };
      result[collectionName(sheetName)] = {
        collection: collectionName(sheetName),
        columns: ['application_logo', 'header_logo', 'banner_logo'],
        rows: [{
          id: 'logo',
          data: {
            application_logo: resolveImageFormula(applicationLogo),
            header_logo: resolveImageFormula(headerLogo),
            banner_logo: resolveImageFormula(bannerLogo)
          }
        }]
      };
      // E–I: each branch's logo, store name and address, for the Flyers page (see branch-details.js).
      const detailsRange = `${quotedName}!${BRANCH_DETAILS_RANGE}`;
      const [shown, formulas] = await Promise.all(['FORMATTED_VALUE', 'FORMULA'].map((valueRenderOption) =>
        sheets.spreadsheets.values.get({ spreadsheetId, range: detailsRange, valueRenderOption })));
      result.branch_details = branchDetailsCollection(shown.data.values || [], formulas.data.values || []);
      onProgress({ phase: 'sheets', completed: index + 1, total: SHEETS.length, sheet: sheetName });
      continue;
    }
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `${quotedName}!A:ZZ`,
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'FORMATTED_STRING'
    });
    result[collectionName(sheetName)] = normalizeSheetValues(sheetName, response.data.values || []);
    onProgress({ phase: 'sheets', completed: index + 1, total: SHEETS.length, sheet: sheetName });
  }

  // Banner page sheets. A missing tab is skipped (the Banner page then has no data) instead of failing the sync.
  const metadata = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets(properties(title))' });
  const titles = (metadata.data.sheets || []).map((sheet) => sheet.properties.title);
  let pricingTitles = [];
  if (pricingSpreadsheetId && pricingSpreadsheetId !== spreadsheetId) {
    try {
      const pricing = await sheets.spreadsheets.get({ spreadsheetId: pricingSpreadsheetId, fields: 'sheets(properties(title))' });
      pricingTitles = (pricing.data.sheets || []).map((sheet) => sheet.properties.title);
    } catch (error) {
      onProgress({ phase: 'warning', message: `Pricing spreadsheet could not be read (${error.message}); using the main spreadsheet.` });
    }
  }
  // Laptops (see laptop-database.js): LAPTOP DB is the Banner page's list and specs (in place of LAPTOP RAW and
  // BANNER SPECS, with KSP pictures from UKSP ICON), and the Flyers page's names and specs. While it is still loading
  // none of these are synced, so the last synced laptops stay; LAPTOP RAW and BANNER SPECS are read only when there
  // is no LAPTOP DB tab.
  let laptopDb = null;
  const laptopDatabaseTitle = titles.find((name) => name.trim().toUpperCase() === LAPTOP_DATABASE_SHEET);
  if (laptopDatabaseTitle) {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${laptopDatabaseTitle.replace(/'/g, "''")}'!${LAPTOP_DATABASE_RANGE}`,
      valueRenderOption: 'FORMATTED_VALUE'
    });
    try {
      laptopDb = parseLaptopDb(response.data.values || []);
    } catch (error) {
      onProgress({ phase: 'warning', message: `${error.message}; the last synced laptops are kept.` });
    }
  }
  if (laptopDb) {
    const iconTitle = titles.find((name) => name.trim().toUpperCase() === UKSP_ICON_SHEET);
    const icons = iconTitle
      ? (await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${iconTitle.replace(/'/g, "''")}'!${UKSP_ICON_RANGE}`,
        valueRenderOption: 'FORMATTED_VALUE'
      })).data.values || []
      : [];
    result.laptop_database = laptopDatabaseCollection(laptopDb);
    result.banner_laptops = bannerLaptopsCollection(laptopDb, icons);
    result.banner_specs = bannerSpecsCollection(laptopDb);
  }

  const bannerValues = {};
  for (const sheetName of Object.values(BANNER_SHEETS)) {
    if (laptopDatabaseTitle && (sheetName === BANNER_SHEETS.banner_laptops || sheetName === BANNER_SHEETS.banner_specs)) continue;
    // Prices: from the matrix itself; NEW PRICING (its IMPORTRANGE copy) only when the matrix cannot be read.
    if (sheetName === BANNER_SHEETS.banner_prices && priceMatrixSpreadsheetId) {
      try {
        const values = await readPriceMatrix(sheets, priceMatrixSpreadsheetId);
        if (values.length < 2) throw new Error('Price matrix has no rows');
        bannerValues[sheetName] = values;
        onProgress({ phase: 'price-source', source: 'matrix' });
        continue;
      } catch (error) {
        onProgress({ phase: 'price-source', source: 'new-pricing', error: error.message });
      }
    }
    const pricingTitle = sheetName === BANNER_SHEETS.banner_prices
      ? pricingTitles.find((name) => name.trim().toUpperCase() === sheetName)
      : null;
    const title = pricingTitle || titles.find((name) => name.trim().toUpperCase() === sheetName);
    if (!title) continue;
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: pricingTitle ? pricingSpreadsheetId : spreadsheetId,
      range: `'${title.replace(/'/g, "''")}'!A:CZ`,
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'FORMATTED_STRING'
    });
    bannerValues[sheetName] = response.data.values || [];
    onProgress({ phase: 'sheets', completed: SHEETS.length, total: SHEETS.length, sheet: sheetName });
  }
  Object.assign(result, normalizeBannerSheets(bannerValues));

  // Feature banners by short name (see feature-banners.js); skipped like the Banner sheets when missing.
  const featuresBannerTitle = titles.find((name) => name.trim().toUpperCase() === FEATURES_BANNER_SHEET);
  if (featuresBannerTitle) {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${featuresBannerTitle.replace(/'/g, "''")}'!A:C`,
      valueRenderOption: 'FORMATTED_VALUE'
    });
    result.features_banner = featuresBannerCollection(response.data.values || []);
  }

  // Ready-made ageing banners for the Banner page (see ageing-banners.js); skipped when the tab is missing.
  const ageingBannerTitle = titles.find((name) => name.trim().toUpperCase() === AGEING_BANNER_SHEET);
  if (ageingBannerTitle) {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${ageingBannerTitle.replace(/'/g, "''")}'!${AGEING_BANNER_RANGE}`,
      valueRenderOption: 'FORMATTED_VALUE'
    });
    result.ageing_banner = ageingBannerCollection(response.data.values || []);
  }

  // Quotation: desktops, mobiles and attachments with their selling prices (see other-prices.js), from the price
  // matrix spreadsheet; a tab that cannot be read is skipped, and when none can be read the last synced ones stay.
  if (priceMatrixSpreadsheetId) {
    const others = await readOtherPrices(sheets, priceMatrixSpreadsheetId, (message) => onProgress({ phase: 'warning', message: `${message}; skipped for the Quotation.` }))
      .catch((error) => { onProgress({ phase: 'warning', message: `Quotation products: ${error.message}` }); return null; });
    if (others && others.rows.length) result.other_prices = others;
    // PRICING MATRIX tab: promo dates, incentives and vendor freebies' claiming (pricing-extras.js). When they cannot
    // be read, the last synced ones stay.
    const extras = await readPricingExtras(sheets, priceMatrixSpreadsheetId, (message) => onProgress({ phase: 'warning', message: `${message}; skipped for the Pricing Matrix.` }))
      .catch((error) => { onProgress({ phase: 'warning', message: `Pricing Matrix extras: ${error.message}` }); return null; });
    if (extras && extras.rows.length) result.pricing_extras = extras;
    // PRICING MATRIX tab: each bundle's freebies (SET OF BUNDLE2, bundle-sets.js). When they cannot be read, the last
    // synced ones stay.
    const sets = await readBundleSets(sheets, priceMatrixSpreadsheetId)
      .catch((error) => { onProgress({ phase: 'warning', message: `${SET_OF_BUNDLE_SHEET}: ${error.message}; the last synced bundle freebies are kept for the Pricing Matrix.` }); return null; });
    if (sets && sets.rows.length) result.bundle_sets = sets;
  }

  // Quotation: the key selling points of desktops, mobiles and accessories (NON-LAPTOP KSP, see non-laptop-ksp.js),
  // from the main spreadsheet, else the pricing or price matrix one. When it cannot be read, the last synced ones stay.
  try {
    const ksp = await readNonLaptopKsp(sheets, [
      { spreadsheetId, titles },
      pricingSpreadsheetId && pricingSpreadsheetId !== spreadsheetId ? { spreadsheetId: pricingSpreadsheetId, titles: pricingTitles } : null,
      priceMatrixSpreadsheetId && priceMatrixSpreadsheetId !== spreadsheetId && priceMatrixSpreadsheetId !== pricingSpreadsheetId ? { spreadsheetId: priceMatrixSpreadsheetId } : null
    ]);
    if (ksp && ksp.rows.length) result.non_laptop_ksp = ksp;
  } catch (error) {
    onProgress({ phase: 'warning', message: `${NON_LAPTOP_KSP_SHEET}: ${error.message}; the last synced specs are kept for the Quotation.` });
  }

  // Clearance banners for ageing laptops (see ageing-monitoring.js): AGEING BANNER MONITORING in PROMO MONITORING,
  // freebie pictures from PERIPHEALS. When it cannot be read, the last synced ones stay.
  try {
    result.ageing_monitoring = await readAgeingMonitoring(sheets, { mainSpreadsheetId: spreadsheetId, mainTitles: titles });
  } catch (error) {
    onProgress({ phase: 'warning', message: `AGEING BANNER MONITORING: ${error.message}; the last synced clearance banners are kept.` });
  }
  // Last unit sale (red) banners: LAST UNIT, in the main spreadsheet or PROMO MONITORING. Without the tab there are
  // none; when it cannot be read, the last synced ones stay.
  try {
    result.last_unit = (await readLastUnit(sheets, { mainSpreadsheetId: spreadsheetId, mainTitles: titles })) || lastUnitCollection([['ITEM DESCRIPTION']]);
  } catch (error) {
    onProgress({ phase: 'warning', message: `LAST UNIT: ${error.message}; the last synced last unit banners are kept.` });
  }

  // Who each application is for (see app-usability.js): DV columns I–K, else the USABILITY tab; skipped when
  // neither has it.
  const dvTitle = titles.find((name) => name.trim().toUpperCase() === USABILITY_DV_SHEET);
  let dvUsability = null;
  if (dvTitle) {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${dvTitle.replace(/'/g, "''")}'!${USABILITY_DV_RANGE}`,
      valueRenderOption: 'FORMATTED_VALUE'
    });
    const values = response.data.values || [];
    if (isUsabilityHeader(values[0]) && values.length > 1) dvUsability = usabilityCollection(values);
  }
  const usabilityTitle = !dvUsability && titles.find((name) => name.trim().toUpperCase() === USABILITY_SHEET);
  if (dvUsability) result.usability = dvUsability;
  else if (usabilityTitle) {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${usabilityTitle.replace(/'/g, "''")}'!A:C`,
      valueRenderOption: 'FORMATTED_VALUE'
    });
    result.usability = usabilityCollection(response.data.values || []);
  }

  // Promo pictures for the Banner page (see promo-icons.js); while PROMO IMAGES is loading the last ones stay.
  const promoImagesTitle = titles.find((name) => name.trim().toUpperCase() === PROMO_IMAGES_SHEET);
  if (promoImagesTitle) {
    try {
      result.promo_icons = await readPromoIcons(sheets, spreadsheetId, promoImagesTitle, (message) => onProgress({ phase: 'warning', message }));
    } catch (error) {
      onProgress({ phase: 'warning', message: `${error.message}; the last synced promo pictures are kept.` });
    }
  }

  // Quotation: each branch's FB / Viber QR links, TIN and manager (see branch-qr.js); skipped when the tab is missing.
  const branchQrTitle = titles.find((name) => name.trim().toUpperCase() === BRANCH_QR_SHEET);
  if (branchQrTitle) {
    try {
      const response = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${branchQrTitle.replace(/'/g, "''")}'!${BRANCH_QR_RANGE}`,
        valueRenderOption: 'FORMATTED_VALUE'
      });
      result.branch_qr = branchQrCollection(response.data.values || []);
    } catch (error) {
      onProgress({ phase: 'warning', message: `${error.message}; the last synced branch QR codes are kept.` });
    }
  }

  // Reco Table recommendations and alternatives per branch (see reco-db.js); skipped when the tab is missing.
  const recoDbTitle = titles.find((name) => name.trim().toUpperCase() === RECO_DB_SHEET);
  if (recoDbTitle) {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${recoDbTitle.replace(/'/g, "''")}'!${RECO_DB_RANGE}`,
      valueRenderOption: 'FORMATTED_VALUE'
    });
    result.reco_db = recoDbCollection(response.data.values || []);
    // LAPTOP DSI tab: the laptops' sellout per branch and day, from the same sheet's A–E (see laptop-sellout.js).
    // When it cannot be read, the last synced sellout is kept.
    try {
      const sellout = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `'${recoDbTitle.replace(/'/g, "''")}'!${SELLOUT_RANGE}`,
        valueRenderOption: 'FORMATTED_VALUE'
      });
      const collection = selloutCollection(sellout.data.values || []);
      if (collection.rows.length) result.laptop_sellout = collection;
    } catch (error) {
      onProgress({ phase: 'warning', message: `DB sellout: ${error.message}; the last synced laptop sellout is kept for LAPTOP DSI.` });
    }
  }

  return result;
}

// The price matrix laid out like NEW PRICING (see price-matrix.js), for the every-minute price check.
async function fetchPriceMatrixValues({ credentialsPath, spreadsheetId }) {
  const { google } = require('googleapis');
  const auth = new google.auth.GoogleAuth({ keyFile: credentialsPath, scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] });
  return readPriceMatrix(google.sheets({ version: 'v4', auth, timeout: REQUEST_TIMEOUT_MS }), spreadsheetId);
}

// One sheet's values (A:Z), for the quick price check (see server/price-watch.js).
async function fetchSheetValues({ credentialsPath, spreadsheetId = DEFAULT_SPREADSHEET_ID }, sheetName) {
  const { google } = require('googleapis');
  const auth = new google.auth.GoogleAuth({ keyFile: credentialsPath, scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] });
  const sheets = google.sheets({ version: 'v4', auth, timeout: REQUEST_TIMEOUT_MS });
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${sheetName.replace(/'/g, "''")}'!A:Z`,
    valueRenderOption: 'UNFORMATTED_VALUE'
  });
  return response.data.values || [];
}

// Several ranges of one spreadsheet in a single request ("'RECO TABLE'!A:ZZ", …) → [values, …] in the same order.
// A tab that does not exist makes the whole request fail, so callers pass only tabs they know are there.
async function fetchRangesValues({ credentialsPath, spreadsheetId = DEFAULT_SPREADSHEET_ID }, ranges) {
  const { google } = require('googleapis');
  const auth = new google.auth.GoogleAuth({ keyFile: credentialsPath, scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] });
  const sheets = google.sheets({ version: 'v4', auth, timeout: REQUEST_TIMEOUT_MS });
  const response = await sheets.spreadsheets.values.batchGet({ spreadsheetId, ranges, valueRenderOption: 'FORMATTED_VALUE' });
  return (response.data.valueRanges || []).map((range) => range.values || []);
}

// The tab names of a spreadsheet.
async function fetchSheetTitles({ credentialsPath, spreadsheetId = DEFAULT_SPREADSHEET_ID }) {
  const { google } = require('googleapis');
  const auth = new google.auth.GoogleAuth({ keyFile: credentialsPath, scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] });
  const sheets = google.sheets({ version: 'v4', auth, timeout: REQUEST_TIMEOUT_MS });
  const response = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties.title' });
  return (response.data.sheets || []).map((sheet) => sheet.properties.title);
}

module.exports = { DEFAULT_SPREADSHEET_ID, DEFAULT_PRICING_SPREADSHEET_ID, SHEETS, fetchSpreadsheetData, fetchSheetValues, fetchPriceMatrixValues, normalizeSheetValues, fetchRangesValues, fetchSheetTitles };