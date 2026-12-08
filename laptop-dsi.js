// LAPTOP DSI tab: shows laptop-dsi.html in a frame and passes it every laptop's inventory per branch (the inventory
// CSV's, else LAPTOP DB's), its sellout per branch and day (DB sheet, laptopDsi from server 1.0.91) and what it is
// filtered by: brand, CPU, GPU and segmentation (LAPTOP DB). The frame only talks through window messages, which are
// only accepted from that frame.
(function () {
  let latest = null;

  const frame = () => document.getElementById('dsiPageFrame');
  function send(message) {
    const target = frame();
    if (target && target.contentWindow) target.contentWindow.postMessage(message, '*');
  }

  // As the server's inventory key (inventory-csv.js itemKey): capitals, single spaces, no "- DEMO" / "- D".
  const itemKey = (value) => String(value || '').replace(/\s+/g, ' ').trim().toUpperCase().replace(/\s*-\s*(DEMO|D)$/, '').trim();
  const clean = (value) => {
    const text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    return text.startsWith('#') ? '' : text;
  };
  // "Mar 5, 2026" from 'YYYY-MM-DD'.
  const day = (iso) => {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  };

  function build(data) {
    const dsi = data.laptopDsi || {};
    const names = Object.assign({}, dsi.names || {});
    const db = new Map((data.laptopDatabase || []).map((laptop) => [itemKey(laptop.item), laptop]));
    const fromCsv = dsi.inventory && Object.keys(dsi.inventory).length > 0;
    const stockOf = {};
    if (fromCsv) Object.assign(stockOf, dsi.inventory);
    else for (const [key, laptop] of db) if (laptop.stock && Object.keys(laptop.stock).length) stockOf[key] = laptop.stock;
    for (const [key, laptop] of db) if (!names[key] && stockOf[key]) names[key] = clean(laptop.item);
    const sellout = dsi.sellout || [];
    const branches = new Set();
    for (const row of sellout) branches.add(row[1]);
    const items = Object.entries(names).map(([key, name]) => {
      const laptop = db.get(key) || {};
      const specs = laptop.specs || {};
      const stock = {};
      Object.entries(stockOf[key] || {}).forEach(([branch, units]) => {
        if (Number(units) > 0) { stock[String(branch).toUpperCase()] = Number(units); branches.add(String(branch).toUpperCase()); }
      });
      return {
        key,
        name,
        brand: clean(laptop.brand).toUpperCase() || (name.match(/^LAP\s*-\s*([A-Z0-9]+)/i) || ['', ''])[1].toUpperCase(),
        cpu: clean(specs.Processor).toUpperCase(),
        gpu: clean(specs.Graphics).toUpperCase(),
        segment: clean(laptop.segment2).toUpperCase(),
        stock
      };
    });
    const lastSale = sellout.reduce((max, row) => (row[2] > max ? row[2] : max), '');
    const asOf = fromCsv ? day(data.inventoryAsOf) : '';
    const saved = new Date(data.inventoryUpdatedAt || '');
    const time = asOf && !Number.isNaN(saved.getTime()) ? `, ${saved.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : '';
    return {
      channel: 'saleskit-dsi-data',
      items,
      sellout,
      branches: [...branches].sort(),
      stockAsOf: asOf ? `${asOf}${time}` : '',
      lastSale: day(lastSale)
    };
  }

  // Called by the page whenever SalesKit data is loaded or refreshed.
  window.updateDsiPage = function (data) {
    latest = build(data || {});
    send(latest);
  };

  // The frame fills the window below the navigation, like the Pricing Matrix frame.
  window.fitDsiFrame = function () {
    const target = frame();
    if (!target || !target.offsetParent) return;
    const scroller = document.documentElement.classList.contains('is-desktop-app') ? document.body : document.scrollingElement;
    const top = target.getBoundingClientRect().top + (scroller ? scroller.scrollTop : 0);
    const box = target.closest('.main-content');
    const gap = box ? parseFloat(getComputedStyle(box).paddingBottom) || 0 : 16;
    target.style.height = `${Math.max(420, Math.floor(window.innerHeight - top - gap))}px`;
  };
  window.addEventListener('resize', window.fitDsiFrame);

  window.addEventListener('message', (event) => {
    const target = frame();
    if (!target || event.source !== target.contentWindow || !event.data) return;
    if (event.data.channel === 'saleskit-dsi-ready') {
      if (latest) send(latest);
    } else if (event.data.channel === 'saleskit-dsi-hotkey') {
      if (typeof window.runSalesKitHotkey === 'function') window.runSalesKitHotkey(event.data.keys || {});
    }
  });
})();
