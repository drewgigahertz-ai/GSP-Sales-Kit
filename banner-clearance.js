// Clearance banner for ageing laptops (Banner page): drawn on a canvas from the laptop's clearance details
// (AGEING BANNER MONITORING, see electron/ageing-monitoring.js): model, part number and specs from LAPTOP DB, the
// discounted cash price, the struck-out BEFORE price, the CLEARANCE SALE burst ("UP TO 50% OFF") and GET FREEBIE with
// its worth and the freebies' pictures joined by "+" (a freebie with no picture shows as a card with its name).
// One drawing serves the screen and Download: it is laid out on 1920×1080 and drawn at 3840×2160.
(function () {
  const W = 1920;
  const H = 1080;
  const SCALE = 2;
  const BLUE = '#1d22ff';
  const RED = '#ff1d25';
  const YELLOW = '#ffe600';
  const INK = '#1b1f2a';
  const FONT = "Outfit, 'Plus Jakarta Sans', Arial, sans-serif";
  const SKEW = Math.tan(14 * Math.PI / 180);
  const SPECS = [['PROCESSOR', 190, 405], ['STORAGE', 605, 405], ['GRAPHICS', 190, 520], ['RESOLUTION', 605, 520], ['MEMORY', 190, 636], ['OS', 605, 636]];

  const money = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');
  const font = (weight, size) => `${weight} ${size}px ${FONT}`;

  // A box leaning like the banner's tabs (x, y: top-left of the upright box).
  function slanted(g, x, y, w, h) {
    const o = SKEW * h / 2;
    g.beginPath();
    g.moveTo(x + o, y); g.lineTo(x + w + o, y); g.lineTo(x + w - o, y + h); g.lineTo(x - o, y + h);
    g.closePath();
  }
  // The largest font size (from size down) at which text fits width.
  function fitSize(g, text, weight, size, width, spacing = 0) {
    for (; size > 14; size -= 1) {
      g.font = font(weight, size);
      g.letterSpacing = `${spacing * size / 100}px`;
      if (g.measureText(text).width <= width) break;
    }
    return size;
  }
  function centred(g, text, x, y, weight, size, color, width, spacing = 0) {
    const s = width ? fitSize(g, text, weight, size, width, spacing) : size;
    g.font = font(weight, s);
    g.letterSpacing = `${spacing * s / 100}px`;
    g.fillStyle = color;
    g.textAlign = 'center';
    g.fillText(text, x, y);
    g.letterSpacing = '0px';
    return s;
  }

  function background(g) {
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#ffffff'); sky.addColorStop(0.38, '#f4f9ff'); sky.addColorStop(1, '#d9ebff');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // faint hexagons, fading in towards the bottom
    g.save();
    const fade = g.createLinearGradient(0, 330, 0, H);
    fade.addColorStop(0, 'rgba(185,214,245,0)'); fade.addColorStop(0.45, 'rgba(185,214,245,.7)'); fade.addColorStop(1, 'rgba(185,214,245,.7)');
    g.strokeStyle = fade; g.lineWidth = 2;
    const r = 46, dx = r * Math.sqrt(3);
    for (let row = 0, y = 330; y < H + r; row += 1, y += r * 1.5) {
      for (let x = (row % 2) * dx / 2 - dx; x < W + dx; x += dx) {
        g.beginPath();
        for (let k = 0; k < 6; k += 1) {
          const a = Math.PI / 3 * k + Math.PI / 6;
          g[k ? 'lineTo' : 'moveTo'](x + r * Math.cos(a), y + r * Math.sin(a));
        }
        g.closePath(); g.stroke();
      }
    }
    g.restore();
    // two soft light bands
    g.save();
    for (const [x, alpha] of [[1000, 0.75], [1500, 0.45]]) {
      g.save(); g.translate(x + 210, 540); g.rotate(28 * Math.PI / 180);
      const band = g.createLinearGradient(-210, 0, 210, 0);
      band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.5, `rgba(255,255,255,${alpha})`); band.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = band; g.fillRect(-210, -800, 420, 1600);
      g.restore();
    }
    g.restore();
  }

  function logo(g, image) {
    if (image && image.naturalWidth) {
      const w = 340, h = w * image.naturalHeight / image.naturalWidth;
      g.drawImage(image, 70, 62 + Math.max(0, (52 - h) / 2), w, h);
    } else {
      centred(g, 'GIGAHERTZ', 240, 108, 800, 56, BLUE, 340);
    }
  }

  function titleAndSpecs(g, c) {
    centred(g, (c.model || '').toUpperCase(), 605, 300, 800, 104, BLUE, 900, -2.5);
    centred(g, c.partNumber || '', 605, 362, 500, 40, '#2b2f3a', 860);
    for (const [label, x, y] of SPECS) {
      slanted(g, x, y, 405, 92);
      g.fillStyle = 'rgba(255,255,255,.94)'; g.fill();
      g.lineWidth = 3; g.strokeStyle = BLUE; g.stroke();
      slanted(g, x + 96, y - 14, 212, 36);
      g.fillStyle = BLUE; g.fill();
      centred(g, label, x + 202, y + 12, 700, 23, '#fff');
      centred(g, (c.specs && c.specs[label]) || '—', x + 202, y + 66, 800, 34, BLUE, 335);
    }
  }

  function price(g, c) {
    // "Discounted Price • Cash Price" tab
    g.font = font(800, 28);
    const first = 'Discounted Price • ', second = 'Cash Price';
    const w1 = g.measureText(first).width, w2 = g.measureText(second).width;
    slanted(g, 248, 752, w1 + w2 + 44, 52);
    g.fillStyle = RED; g.fill();
    g.textAlign = 'left';
    g.fillStyle = '#fff'; g.fillText(first, 270, 788);
    g.fillStyle = YELLOW; g.fillText(second, 270 + w1, 788);
    // the price
    g.save();
    g.shadowColor = 'rgba(20,10,120,.25)'; g.shadowBlur = 20; g.shadowOffsetY = 10;
    slanted(g, 228, 798, 690, 172);
    const blue = g.createLinearGradient(228, 0, 918, 0);
    blue.addColorStop(0, '#2a12ff'); blue.addColorStop(1, '#1b06d8');
    g.fillStyle = blue; g.fill();
    g.restore();
    const number = money(c.cash);
    const size = fitSize(g, number, 800, 138, 470, -2);
    g.font = font(800, size); g.letterSpacing = `${-2 * size / 100}px`;
    const nw = g.measureText(number).width;
    g.letterSpacing = '0px';
    g.font = font(800, 44);
    const pw = g.measureText('PHP').width;
    const left = 573 - (pw + 18 + nw) / 2;
    g.fillStyle = '#fff'; g.textAlign = 'left';
    g.fillText('PHP', left, 930);
    g.font = font(800, size); g.letterSpacing = `${-2 * size / 100}px`;
    g.fillText(number, left + pw + 18, 935);
    g.letterSpacing = '0px';
    // BEFORE, struck out, then SAVE (AGEING BANNER MONITORING SAVE, else the difference)
    if (c.before > c.cash) {
      const save = c.save || c.before - c.cash;
      g.font = font(800, 28);
      const bw = g.measureText('BEFORE').width + 40;
      g.font = font(800, 40);
      const old = money(c.before), ow = g.measureText(old).width;
      g.font = font(800, 26);
      const phpw = g.measureText('PHP').width;
      const whiteW = phpw + ow + 56;
      g.font = font(800, 28);
      const saveLabel = 'SAVE PHP ', saveLabelW = g.measureText(saveLabel).width;
      g.font = font(800, 36);
      const saveNumW = g.measureText(money(save)).width;
      const saveW = save > 0 ? saveLabelW + saveNumW + 44 : 0;
      // the row ends at the price box's right edge (or starts under its left part when it is long)
      const x = Math.max(250, 912 - (bw - 4 + whiteW + (saveW ? saveW + 8 : 0)));
      slanted(g, x + bw - 4, 958, whiteW, 52);
      g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = RED; g.stroke();
      slanted(g, x, 958, bw, 52);
      g.fillStyle = RED; g.fill();
      g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = font(800, 28);
      g.fillText('BEFORE', x + 20, 994);
      const x0 = x + bw + 14;
      g.fillStyle = RED; g.font = font(800, 26); g.fillText('PHP', x0, 994);
      g.font = font(800, 40); g.fillText(old, x0 + phpw + 10, 998);
      g.beginPath(); g.moveTo(x0 + phpw + 4, 990); g.lineTo(x0 + phpw + ow + 18, 976);
      g.lineWidth = 3; g.strokeStyle = RED; g.stroke();
      if (saveW) {
        const sx = x + bw - 4 + whiteW + 8;
        slanted(g, sx, 958, saveW, 52);
        g.fillStyle = YELLOW; g.fill();
        g.fillStyle = BLUE; g.font = font(800, 28); g.fillText(saveLabel, sx + 22, 994);
        g.font = font(800, 36); g.fillText(money(save), sx + 22 + saveLabelW, 996);
      }
    }
  }

  function burst(g) {
    const cx = 1505, cy = 407, n = 22;
    g.beginPath();
    for (let i = 0; i < n * 2; i += 1) {
      const a = Math.PI * i / n - Math.PI / 2, r = i % 2 ? 0.8369 : 1;
      g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * 316 * r, cy + Math.sin(a) * 276 * r);
    }
    g.closePath(); g.fillStyle = BLUE; g.fill();
    g.save(); g.translate(1505, 300); g.rotate(-2 * Math.PI / 180);
    centred(g, 'CLEARANCE', 0, -6, 800, 76, '#fff', 470, -2);
    // SALE: yellow with a thick blue outline
    g.font = font(800, 236); g.letterSpacing = '-8px'; g.textAlign = 'center';
    g.lineJoin = 'round'; g.lineWidth = 20; g.strokeStyle = BLUE; g.strokeText('SALE', 0, 172);
    g.fillStyle = YELLOW; g.fillText('SALE', 0, 172);
    g.letterSpacing = '0px';
    g.restore();
    // the red ribbon
    g.save(); g.translate(1205, 465);
    const poly = (points, color) => { g.beginPath(); points.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); g.fillStyle = color; g.fill(); };
    poly([[40, 148], [120, 148], [104, 170], [52, 170]], '#8a0007');
    poly([[0, 30], [590, 4], [600, 128], [14, 160]], RED);
    poly([[120, 150], [520, 138], [470, 168], [140, 166]], '#c00010');
    g.restore();
    g.save(); g.translate(1518, 548); g.rotate(-4 * Math.PI / 180);
    g.font = font(800, 112); g.letterSpacing = '-4px';
    const pw = g.measureText('50%OFF').width;
    g.letterSpacing = '0px';
    const left = -(pw + 76) / 2;
    g.fillStyle = '#fff'; g.font = font(800, 46); g.textAlign = 'left';
    g.fillText('UP', left, -6); g.fillText('TO', left, 34);
    g.font = font(800, 112); g.letterSpacing = '-4px'; g.fillStyle = YELLOW;
    g.fillText('50%OFF', left + 76, 38);
    g.letterSpacing = '0px';
    g.restore();
  }

  // A product photo without its white border.
  function trimmed(image) {
    const c = document.createElement('canvas');
    const w = c.width = image.naturalWidth, h = c.height = image.naturalHeight;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(image, 0, 0);
    let data;
    try { data = g.getImageData(0, 0, w, h).data; } catch { return image; }
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const k = (y * w + x) * 4;
      if (data[k + 3] > 20 && (data[k] < 235 || data[k + 1] < 235 || data[k + 2] < 235)) {
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    if (x1 < 0) return image;
    const out = document.createElement('canvas');
    out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }

  function wrap(g, text, width) {
    const lines = [];
    let line = '';
    for (const word of String(text).split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && g.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }

  function freebies(g, c, pictures) {
    const list = c.freebies || [];
    if (!list.length) return;
    centred(g, 'GET FREEBIE', 1500, 696, 800, 34, INK);
    if (c.worth) {
      g.font = font(800, 80); g.letterSpacing = '-2px';
      const ww = g.measureText(money(c.worth)).width;
      g.letterSpacing = '0px';
      g.font = font(800, 28);
      const pw = g.measureText('Php').width;
      const left = 1500 - (pw + 6 + ww) / 2;
      g.fillStyle = RED; g.textAlign = 'left';
      g.fillText('Php', left, 742);
      g.font = font(800, 80); g.letterSpacing = '-2px';
      g.fillText(money(c.worth), left + pw + 6, 775);
      g.letterSpacing = '0px';
    }
    const n = list.length;
    const boxH = n >= 3 ? 220 : n === 2 ? 250 : 270;
    const boxW = n >= 3 ? 230 : 330;
    const cardW = n >= 3 ? 220 : 250, cardH = 190;
    const plus = 50;
    // each item's drawn size
    const sizes = list.map((f, i) => {
      const p = pictures[i];
      if (!p) return { w: cardW, h: cardH };
      const s = Math.min(boxW / p.width, boxH / p.height);
      return { w: p.width * s, h: p.height * s };
    });
    const total = sizes.reduce((sum, s) => sum + s.w, 0) + plus * (n - 1);
    const scale = Math.min(1, 820 / total);
    let x = 1475 - total * scale / 2;
    const mid = 918;
    list.forEach((f, i) => {
      const s = { w: sizes[i].w * scale, h: sizes[i].h * scale };
      if (i) {
        centred(g, '+', x + plus * scale / 2, mid + 14, 800, 40, INK);
        x += plus * scale;
      }
      const p = pictures[i];
      if (p) {
        g.save(); g.globalCompositeOperation = 'multiply';
        g.drawImage(p, x, mid - s.h / 2, s.w, s.h);
        g.restore();
      } else {
        const y = mid - s.h / 2, r = 16;
        g.beginPath(); g.roundRect(x, y, s.w, s.h, r);
        g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3; g.strokeStyle = BLUE; g.stroke();
        const size = n >= 3 ? 19 : 22;
        g.font = font(800, size);
        const lines = wrap(g, (f.label || '').toUpperCase(), s.w - 28).slice(0, 5);
        const lineH = size * 1.2;
        lines.forEach((line, k) => centred(g, line, x + s.w / 2, y + s.h / 2 - (lines.length - 1) * lineH / 2 + k * lineH + size * 0.35, 800, size, BLUE));
      }
      x += s.w;
    });
  }

  function load(url) {
    return new Promise((resolve) => {
      if (!url) return resolve(null);
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => resolve(image);
      image.onerror = () => {
        // Not readable for the canvas: shown without trimming (Download then leaves it out).
        const plain = new Image();
        plain.onload = () => { plain.unreadable = true; resolve(plain); };
        plain.onerror = () => resolve(null);
        plain.src = url;
      };
      image.src = url;
    });
  }

  // clearance: { model, partNumber, specs, cash, before, worth, freebies: [{ label, picture }] };
  // urls: { logo, freebies: [url] } (pictures as the page can show them). Draws on canvas (3840×2160).
  // options.readableOnly: pictures the canvas may not read are left out (so the drawing can be saved as a file).
  // Bottom right, below the freebies (like the generated banner's).
  function finePrint(g, color = '#475569') {
    g.font = `italic 400 18px Arial, 'Segoe UI', sans-serif`;
    g.fillStyle = color;
    g.textAlign = 'right';
    g.fillText('Prices are subject to change without prior notice.', W - 34, H - 16);
  }

  // The logo at (x, y), w wide; white: drawn all white (on blue).
  function logoAt(g, image, x, y, w, white) {
    if (image && image.naturalWidth) {
      const h = w * image.naturalHeight / image.naturalWidth;
      g.save();
      if (white) g.filter = 'brightness(0) invert(1)';
      g.drawImage(image, x, y, w, h);
      g.restore();
    } else {
      g.textAlign = 'left';
      g.font = font(800, Math.round(w / 6));
      g.fillStyle = white ? '#fff' : BLUE;
      g.fillText('GIGAHERTZ', x, y + w / 6);
    }
  }


  // ---------- Layout 4: last unit sale (red): laptops in LAST UNIT and AGEING promos (options.layout 'lastunit') ----------
  // Left: model, part number, the specs in slanted boxes (2 x 3, a gold tab with the spec's name), the discounted price (NOW ONLY, in the gold box) and the struck-out
  // BEFORE price with LESS (the discount) under it. Middle:
  // "Bundled with" the freebies (their names, then the pictures on a white brush stroke). Right: the white logo and the
  // LAST UNIT SALE / UP TO 30% OFF / UNTIL SUPPLIES LAST! ribbon.
  const LU_GOLD = '#FFE400';
  const LU_RED = '#e3141b';
  function luBackground(g) {
    const glow = g.createRadialGradient(W * 0.42, H * 0.45, 80, W * 0.5, H * 0.5, W * 0.72);
    // deep red, a little lighter behind the middle, so the white and yellow stand out
    glow.addColorStop(0, '#d9161b'); glow.addColorStop(0.55, '#b30f13'); glow.addColorStop(1, '#7a0609');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    // soft dots in staggered rows
    g.save();
    g.fillStyle = 'rgba(255,255,255,.035)';
    for (let row = 0, y = 22; y < H + 30; row += 1, y += 52) {
      for (let x = (row % 2) * 34 - 10; x < W + 40; x += 68) { g.beginPath(); g.ellipse(x, y, 24, 17, 0, 0, Math.PI * 2); g.fill(); }
    }
    g.restore();
  }
  // Text leaning right (italic made by skewing, so every font leans the same).
  function leaning(g, text, x, y, weight, size, color, align = 'center', maxW = 0) {
    if (maxW) size = fitSize(g, text, weight, size, maxW);
    g.save();
    g.translate(x, y); g.transform(1, 0, -0.2, 1, 0, 0);
    g.font = font(weight, size); g.textAlign = align; g.fillStyle = color;
    g.fillText(text, 0, 0);
    g.restore();
    return size;
  }
  const poly = (g, points, fill, stroke, lineWidth) => {
    g.beginPath(); points.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.lineWidth = lineWidth; g.strokeStyle = stroke; g.lineJoin = 'round'; g.stroke(); }
  };
  function sparkle(g, x, y, r, color) {
    g.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = Math.PI / 4 * i - Math.PI / 2, d = i % 2 ? r * 0.28 : r;
      g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    g.closePath(); g.fillStyle = color; g.fill();
  }
  // A white paint splash behind the freebies' pictures: a ragged oval with streaks out to the sides and a few
  // specks (fixed, so it looks the same every time).
  function brush(g, cx, cy, w, h) {
    const wave = (i, k) => Math.sin(i * k * 12.9898) * 0.5 + 0.5;
    g.save();
    g.translate(cx, cy); g.rotate(-4 * Math.PI / 180);
    g.fillStyle = '#fff';
    g.beginPath();
    const n = 72;
    for (let i = 0; i <= n; i += 1) {
      const t = Math.PI * 2 * i / n;
      const r = 0.86 + 0.1 * wave(i, 1.7) + (i % 6 === 0 ? 0.12 * wave(i, 3.1) : 0) - (i % 7 === 3 ? 0.1 : 0);
      const x = Math.cos(t) * w / 2 * r * (1 + 0.06 * Math.sin(t * 3)), y = Math.sin(t) * h / 2 * r;
      g[i ? 'lineTo' : 'moveTo'](x, y);
    }
    g.closePath(); g.fill();
    // dry-brush streaks out of the left and right ends
    for (let i = 0; i < 9; i += 1) {
      const y = -h * 0.36 + i * h * 0.09, side = i % 2 ? 1 : -1;
      const len = w * (0.08 + 0.12 * wave(i, 2.3)), thick = 3 + 6 * wave(i, 5.9);
      const x0 = side * w * (0.4 + 0.04 * wave(i, 7.1));
      g.beginPath(); g.moveTo(x0, y - thick / 2); g.lineTo(x0 + side * len, y); g.lineTo(x0, y + thick / 2); g.closePath(); g.fill();
    }
    // specks
    for (let i = 0; i < 16; i += 1) {
      const t = Math.PI * 2 * wave(i, 4.3), d = 0.58 + 0.2 * wave(i, 8.8);
      g.beginPath(); g.arc(Math.cos(t) * w * d, Math.sin(t) * h * d, 1.5 + 3 * wave(i, 6.6), 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }
  // The specs in two columns of slanted see-through boxes, each with its name on a gold tab (like the blue banner's).
  // A value too long for its box loses the part in brackets ("16" WQXGA (2560 x 1600) 240Hz" → "16" WQXGA 240Hz").
  const LU_SPECS = ['PROCESSOR', 'STORAGE', 'GRAPHICS', 'RESOLUTION', 'MEMORY', 'OS'];
  function luSpecBoxes(g, c, x) {
    const specs = c.specs || {};
    const bw = 228, bh = 70, gapX = 16, top = 408, step = 88;
    LU_SPECS.forEach((label, i) => {
      const bx = x + 8 + (i % 2) * (bw + gapX), by = top + Math.floor(i / 2) * step;
      let value = String(specs[label] || '—');
      if (label === 'OS') value = value.toUpperCase();
      g.font = font(800, 17);
      if (g.measureText(value).width > bw - 34) value = value.replace(/\s*\([^)]*\)/, '');
      slanted(g, bx, by, bw, bh);
      g.fillStyle = 'rgba(90,0,0,.25)'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke();
      slanted(g, bx + 44, by - 13, 140, 28);
      g.fillStyle = LU_GOLD; g.fill();
      g.save(); g.shadowColor = 'rgba(110,0,0,.75)'; g.shadowBlur = 3; g.shadowOffsetY = 1;
      centred(g, label, bx + 114, by + 8, 800, 17, '#fff');
      g.restore();
      centred(g, value, bx + bw / 2, by + 52, 800, 26, '#fff', bw - 34);
    });
    g.textAlign = 'left';
  }
  function luLeft(g, c) {
    const x = 134;
    const model = c.model || '';
    const ts = fitSize(g, model, 800, 100, 760, -1.5);
    g.font = font(800, ts); g.letterSpacing = `${-1.5 * ts / 100}px`; g.fillStyle = '#fff'; g.textAlign = 'left';
    g.fillText(model, x, 290);
    g.letterSpacing = '0px';
    g.font = font(500, fitSize(g, c.partNumber || '', 500, 60, 640)); g.fillText(c.partNumber || '', x, 352);
    luSpecBoxes(g, c, x);
    const save = c.save || (c.cash > 0 && c.before > c.cash ? c.before - c.cash : 0);
    if (c.cash > 0) {
      const top = 684, boxW = 462, boxH = 150;
      // gold gradient border and price (light gold at the top, deeper gold at the bottom)
      const frame = g.createLinearGradient(x, top, x + boxW, top + boxH);
      frame.addColorStop(0, '#fff4a3'); frame.addColorStop(0.35, LU_GOLD); frame.addColorStop(0.7, '#e9a900'); frame.addColorStop(1, '#ffe57a');
      g.lineWidth = 5; g.strokeStyle = frame; g.strokeRect(x, top, boxW, boxH);
      g.font = font(600, 30); g.fillStyle = '#fff'; g.fillText('NOW ONLY', x + 22, top + 42);
      const number = money(c.cash);
      const ns = fitSize(g, number, 800, 112, boxW - 150, -1);
      const gold = g.createLinearGradient(0, top + 50, 0, top + 140);
      gold.addColorStop(0, '#fff8b8'); gold.addColorStop(0.45, LU_GOLD); gold.addColorStop(1, '#eba800');
      g.fillStyle = gold;
      g.font = font(800, 44); g.fillText('PHP', x + 22, top + 100);
      const pw = g.measureText('PHP').width;
      g.font = font(800, ns); g.letterSpacing = `${-ns / 100}px`; g.fillText(number, x + 22 + pw + 8, top + 134);
      g.letterSpacing = '0px';
    }
    if (c.before > 0) {
      const y = 896;
      g.font = font(800, 42); g.fillStyle = '#fff'; g.fillText('BEFORE:', x - 6, y);
      let bx = x - 6 + g.measureText('BEFORE: ').width;
      g.font = font(800, 22); g.fillText('PHP', bx, y - 18);
      bx += g.measureText('PHP').width + 2;
      const old = money(c.before);
      g.font = font(800, 42); g.fillText(old, bx, y);
      const ow = g.measureText(old).width;
      g.fillRect(bx - 4, y - 16, ow + 8, 4);
      if (save > 0) {
        g.font = font(800, 34); g.fillStyle = LU_GOLD; g.fillText(`LESS PHP ${money(save)}`, x - 6, y + 48);
      }
    }
  }
  function luMiddle(g, c, pictures) {
    const list = c.freebies || [];
    if (!list.length) return;
    const cx = 826;
    // "Bundled with" between two thin gold lines, then each freebie's name in white (a gold + between them);
    // three or more freebies in smaller letters
    g.font = font(700, 26);
    const hw = g.measureText('Bundled with').width;
    centred(g, 'Bundled with', cx, 436, 700, 26, '#fff');
    g.fillStyle = LU_GOLD;
    g.fillRect(cx - hw / 2 - 64, 427, 48, 3); g.fillRect(cx + hw / 2 + 16, 427, 48, 3);
    const size = list.length > 2 ? 20 : 23;
    let y = 482;
    list.slice(0, 4).forEach((item, i) => {
      if (i) { centred(g, '+', cx, y + 2, 800, 26, LU_GOLD); y += 32; }
      g.font = font(800, size);
      const lines = wrap(g, (item.label || '').toUpperCase(), 340).slice(0, 3);
      lines.forEach((line) => { centred(g, line, cx, y, 800, size, '#fff', 350); y += size + 6; });
    });
    g.textAlign = 'left';
    // the pictures on a white brush stroke
    const shown = pictures.map((p, i) => [p, i]).filter(([p]) => p);
    if (!shown.length) return;
    const top = y + 18, bottom = 872, areaH = bottom - top;
    if (areaH < 90) return;
    const maxW = 360;
    const each = (maxW - (shown.length - 1) * 16) / shown.length;
    const sizes = shown.map(([p]) => { const k = Math.min(each / p.width, (areaH - 40) / p.height); return [p.width * k, p.height * k]; });
    const totalW = sizes.reduce((a, [w]) => a + w, 0) + (shown.length - 1) * 16;
    const maxH = Math.max(...sizes.map(([, h]) => h));
    const mid = top + areaH / 2;
    brush(g, cx - 6, mid, Math.max(totalW * 1.02, 280), Math.min(Math.max(maxH * 0.78, 100), 150));
    let x = cx - totalW / 2;
    shown.forEach(([p], i) => {
      const [w, h] = sizes[i];
      g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(p, x, mid - h / 2, w, h); g.restore();
      x += w + 16;
    });
  }
  function luRight(g, logoImage) {
    const cx = 1460;
    logoAt(g, logoImage, cx - 190, 228, 380, true);
    g.fillStyle = '#9e0c0c';
    g.fillRect(1262, 318, 256, 4);
    g.fillRect(1310, 760, 284, 4);
    // decorations behind the ribbon
    poly(g, [[1640, 360], [1806, 308], [1720, 446]], '#c8101a');
    poly(g, [[1700, 330], [1806, 308], [1760, 392]], '#ff3b30');
    poly(g, [[1684, 420], [1752, 392], [1742, 432]], LU_GOLD);
    poly(g, [[1680, 352], [1708, 404], [1666, 392]], LU_GOLD);
    poly(g, [[1020, 694], [1132, 640], [1104, 718]], '#c8101a');
    poly(g, [[1062, 676], [1132, 640], [1118, 696]], '#ff3b30');
    poly(g, [[1072, 642], [1124, 620], [1112, 652]], LU_GOLD);
    poly(g, [[1086, 720], [1128, 690], [1124, 744]], LU_GOLD);
    sparkle(g, 1176, 410, 18, LU_GOLD);
    sparkle(g, 1700, 735, 18, '#1b1b1b');
    g.fillStyle = '#ff6b5b'; g.fillRect(1196, 318, 3, 26); g.fillRect(1184, 330, 27, 3);
    g.fillStyle = '#1b1b1b'; g.fillRect(1168, 655, 3, 24); g.fillRect(1158, 666, 24, 3);
    // LAST
    // a white border round LAST and the UNIT SALE band, like UP TO 30% OFF
    poly(g, [[1218, 342], [1618, 342], [1660, 452], [1196, 452]], LU_RED, '#fff', 6);
    poly(g, [[1560, 342], [1618, 342], [1660, 452], [1640, 452]], '#b90d14');
    leaning(g, 'LAST', 1250, 438, 900, 104, '#fff', 'left');
    // UNIT SALE on a yellow band
    const band = g.createLinearGradient(1130, 0, 1820, 0);
    band.addColorStop(0, LU_GOLD); band.addColorStop(0.7, '#ffd400'); band.addColorStop(1, '#ffb000');
    poly(g, [[1150, 446], [1818, 446], [1740, 632], [1118, 632]], band, '#fff', 6);
    poly(g, [[1663, 449], [1813, 449], [1788, 508]], '#ffa800');
    // centred in the band (it slants, so a little left of the middle), narrow enough that the E stays inside
    leaning(g, 'UNIT SALE', 1450, 598, 900, 132, '#111', 'center', 560);
    // UP TO 30% OFF
    poly(g, [[1186, 640], [1660, 640], [1636, 748], [1164, 748]], LU_RED, '#fff', 5);
    leaning(g, 'UP TO 30% OFF', 1412, 720, 900, 72, '#fff', 'center', 440);
    leaning(g, 'UNTIL SUPPLIES LAST!', 1452, 830, 800, 46, '#fff', 'center', 470);
  }
  function drawLastUnit(g, c, logoImage, pictures) {
    luBackground(g);
    luLeft(g, c);
    luMiddle(g, c, pictures);
    luRight(g, logoImage);
    finePrint(g, 'rgba(255,255,255,.85)');
  }

  async function draw(canvas, clearance, urls = {}, options = {}) {
    canvas.width = W * SCALE;
    canvas.height = H * SCALE;
    const usable = (image) => (image && options.readableOnly && image.unreadable ? null : image);
    const [logoImage, ...freebieImages] = (await Promise.all([load(urls.logo), ...(urls.freebies || []).map(load)])).map(usable);
    if (document.fonts && document.fonts.load) {
      await Promise.all([document.fonts.load(font(800, 40)), document.fonts.load(font(700, 20)), document.fonts.load(font(500, 20))]).catch(() => {});
    }
    const g = canvas.getContext('2d');
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    g.textBaseline = 'alphabetic';
    const pictures = (clearance.freebies || []).map((f, i) => (freebieImages[i] ? trimmed(freebieImages[i]) : null));
    if (options.layout === 'lastunit') {
      drawLastUnit(g, clearance, logoImage, pictures);
      return canvas;
    }
    background(g);
    logo(g, logoImage);
    titleAndSpecs(g, clearance);
    price(g, clearance);
    burst(g);
    freebies(g, clearance, pictures);
    finePrint(g);
    return canvas;
  }

  window.BannerClearance = { draw };
})();
