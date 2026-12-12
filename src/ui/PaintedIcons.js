// 保持 Canvas 指令和随机调用顺序，复用相同的杯身、杯口绘制流程。
function fillAndStroke(ctx, fill, stroke, width, join) {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  if (join) ctx.lineJoin = join;
  ctx.stroke();
}

function paintingContext(canvas, width, height) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  return ctx;
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255
  };
}

function rgbaStr({ r, g, b }, a = 1) {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`;
}

function mixRgb(c1, c2, t) {
  return {
    r: c1.r + (c2.r - c1.r) * t,
    g: c1.g + (c2.g - c1.g) * t,
    b: c1.b + (c2.b - c1.b) * t
  };
}

function shiftRgb(hex, lightDelta = 0, coolMix = 0) {
  const c = hexToRgb(hex);
  const target = lightDelta >= 0 ? { r: 255, g: 253, b: 247 } : { r: 72, g: 92, b: 112 };
  const shifted = mixRgb(c, target, Math.min(1, Math.abs(lightDelta)));
  if (coolMix > 0) {
    return mixRgb(shifted, { r: 110, g: 146, b: 175 }, coolMix);
  }
  return shifted;
}

function drawOrganicBlob(ctx, cx, cy, rx, ry, angle, rand, jitter = 0.16, points = 14) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();

  const pts = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    const wob = 1 + (rand() - 0.5) * 2 * jitter + 0.08 * Math.sin(a * 3 + rand() * 2);
    pts.push({
      x: Math.cos(a) * rx * wob,
      y: Math.sin(a) * ry * wob
    });
  }

  const last = pts[pts.length - 1];
  const first = pts[0];
  ctx.moveTo((last.x + first.x) * 0.5, (last.y + first.y) * 0.5);
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const next = pts[(i + 1) % pts.length];
    ctx.quadraticCurveTo(p.x, p.y, (p.x + next.x) * 0.5, (p.y + next.y) * 0.5);
  }
  ctx.closePath();
  ctx.restore();
}

function paintBrushStroke(ctx, x1, y1, x2, y2, width, colorStr, rand, jitter = 1.6) {
  ctx.save();
  ctx.strokeStyle = colorStr;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const mx = (x1 + x2) * 0.5 + (rand() - 0.5) * jitter * 2.2;
  const my = (y1 + y2) * 0.5 + (rand() - 0.5) * jitter * 2.2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(mx, my, x2, y2);
  ctx.stroke();
  ctx.restore();
}

function paintGouacheDab(ctx, cx, cy, rx, ry, angle, baseHex, rand, opts = {}) {
  const shadeRgb = opts.shadeHex ? hexToRgb(opts.shadeHex) : shiftRgb(baseHex, -0.22, 0.18);
  const midRgb = hexToRgb(baseHex);
  const hiRgb = opts.hiHex ? hexToRgb(opts.hiHex) : shiftRgb(baseHex, 0.42);
  const jitter = opts.jitter ?? 0.15;

  // 1. Chromatic under-shadow offset toward lower-right
  if (!opts.noShadow) {
    const shadowCol = shiftRgb(baseHex, -0.35, 0.42);
    drawOrganicBlob(ctx, cx + rx * 0.14, cy + ry * 0.16, rx * 0.96, ry * 0.92, angle, rand, 0.14);
    ctx.fillStyle = rgbaStr(shadowCol, 0.24);
    ctx.fill();
  }

  // 2. Layered gouache body strokes
  const layers = opts.layers ?? 4;
  for (let i = 0; i < layers; i++) {
    const ox = (rand() - 0.5) * rx * 0.22;
    const oy = (rand() - 0.5) * ry * 0.22;
    const scale = 1.0 - i * 0.06;
    const col = i === 0 ? shadeRgb : mixRgb(shadeRgb, midRgb, 0.45 + (i / layers) * 0.55);
    drawOrganicBlob(
      ctx,
      cx + ox,
      cy + oy,
      rx * scale,
      ry * scale,
      angle + (rand() - 0.5) * 0.25,
      rand,
      jitter
    );
    ctx.fillStyle = rgbaStr(col, i === 0 ? 0.88 : 0.78);
    ctx.fill();
  }

  // 3. Directional impasto highlight ridge on upper-left
  const hiAngle = angle - 0.2;
  const hDx = Math.cos(hiAngle) * rx * 0.36;
  const hDy = Math.sin(hiAngle) * ry * 0.28;
  paintBrushStroke(
    ctx,
    cx - rx * 0.25 - hDx * 0.35,
    cy - ry * 0.28 - hDy * 0.35,
    cx - rx * 0.05 + hDx * 0.3,
    cy - ry * 0.18 + hDy * 0.3,
    Math.max(3, Math.min(rx, ry) * 0.34),
    rgbaStr(hiRgb, opts.hiAlpha ?? 0.62),
    rand,
    1.2
  );
}

function applyColdPressGrain(ctx, w, h, rand, { grainAmp = 18, fleckCount = 4, dryEdge = true } = {}) {
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;

  // Collect sample opaque interior colors for stray paper pigment flecks
  const interiorColors = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const a = data[idx + 3];
      if (a === 0) continue;

      // Multi-scale cold-press watercolor tooth
      const fine = Math.sin(x * 1.45 + y * 0.85) * Math.cos(x * 0.62 - y * 1.38);
      const pebble = Math.sin(x * 0.31 + 1.2) * Math.sin(y * 0.34 + 0.7);
      const n = (rand() - 0.5) * 2.0;
      const delta = (fine * 0.38 + pebble * 0.28 + n * 0.52) * grainAmp;

      data[idx] = Math.min(255, Math.max(0, data[idx] + delta));
      data[idx + 1] = Math.min(255, Math.max(0, data[idx + 1] + delta));
      data[idx + 2] = Math.min(255, Math.max(0, data[idx + 2] + delta * 0.92));

      // Chalky dry-brush edge erosion
      if (dryEdge && a < 238) {
        const drop = (rand() - 0.45) * 95 + pebble * 48;
        data[idx + 3] = Math.min(255, Math.max(0, a + drop));
      }

      if (a > 190 && (x + y) % 19 === 0) {
        interiorColors.push([data[idx], data[idx + 1], data[idx + 2]]);
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  // Add 2-4 delicate stray gouache paint flecks outside main stroke
  if (fleckCount > 0 && interiorColors.length > 0) {
    for (let i = 0; i < fleckCount; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = w * (0.32 + rand() * 0.13);
      const fx = w * 0.5 + Math.cos(ang) * dist;
      const fy = h * 0.5 + Math.sin(ang) * dist;
      const col = interiorColors[Math.floor(rand() * interiorColors.length)];
      ctx.fillStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${0.42 + rand() * 0.4})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 1.0 + rand() * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function renderBaseGouacheSwatch(canvas, liquid) {
  const size = 112;
  const ctx = paintingContext(canvas, size, size);

  const rand = mulberry32(hashSeed(`base_${liquid.id}`));
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Painterly angled palette-knife smear / gouache dab
  const angle = (rand() - 0.5) * 0.9;
  paintGouacheDab(ctx, cx, cy, size * 0.31, size * 0.25, angle, liquid.swatch, rand, {
    shadeHex: liquid.absorb,
    jitter: 0.20,
    layers: 5,
    hiAlpha: liquid.creaminess > 0.7 ? 0.72 : 0.58
  });

  // Extra creamy swirl or translucent sparkle accent depending on base texture
  if (liquid.creaminess > 0.7) {
    const swirlCol = shiftRgb(liquid.swatch, 0.55);
    paintBrushStroke(
      ctx,
      cx - 16,
      cy + 4,
      cx + 15,
      cy - 10,
      5.5,
      rgbaStr(swirlCol, 0.52),
      rand,
      3.5
    );
  } else {
    // Tiny hand-dabbed white gouache glints for translucent tea/soda/cocktail
    ctx.fillStyle = 'rgba(255, 254, 248, 0.85)';
    for (let i = 0; i < 3; i++) {
      const sx = cx + (rand() - 0.5) * 28;
      const sy = cy + (rand() - 0.5) * 24;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.8 + rand() * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (liquid.isCocktail) {
      // Crisp 4-point cocktail sparkle star at upper-right
      const sx = cx + 16;
      const sy = cy - 14;
      ctx.fillStyle = 'rgba(255, 254, 246, 0.94)';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? 11 : 3.2;
        const px = sx + Math.cos(a) * r;
        const py = sy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  applyColdPressGrain(ctx, size, size, rand, { grainAmp: 20, fleckCount: 4 });
}

export function renderToppingMiniPainting(canvas, toppingId) {
  const size = 112;
  const ctx = paintingContext(canvas, size, size);

  const rand = mulberry32(hashSeed(`topping_${toppingId}`));
  const cx = size * 0.5;
  const cy = size * 0.52;

  if (toppingId === 'ice') {
    // Two overlapping slanted frosty pale-aqua ice cubes with thick white edges
    const drawCube = (x, y, s, rot) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      drawOrganicBlob(ctx, 4, 5, s * 0.56, s * 0.54, 0.1, rand, 0.08, 12);
      ctx.fillStyle = 'rgba(130, 178, 198, 0.25)';
      ctx.fill();

      drawOrganicBlob(ctx, 0, 0, s * 0.55, s * 0.53, 0.05, rand, 0.07, 12);
      ctx.fillStyle = 'rgba(209, 239, 248, 0.92)';
      ctx.fill();

      drawOrganicBlob(ctx, -2, -2, s * 0.36, s * 0.34, 0, rand, 0.09, 10);
      ctx.fillStyle = 'rgba(244, 252, 255, 0.82)';
      ctx.fill();

      paintBrushStroke(ctx, -s * 0.34, -s * 0.34, s * 0.25, -s * 0.38, 4.5, 'rgba(255,255,255,0.9)', rand, 0.8);
      paintBrushStroke(ctx, -s * 0.36, -s * 0.25, -s * 0.36, s * 0.22, 3.8, 'rgba(255,255,255,0.75)', rand, 0.8);
      ctx.restore();
    };
    drawCube(cx + 9, cy - 8, 36, 0.24);
    drawCube(cx - 8, cy + 7, 42, -0.14);
  } else if (toppingId === 'mint') {
    // Two overlapping fresh mint leaves with delicate light midrib strokes
    paintGouacheDab(ctx, cx - 10, cy + 5, 22, 13, -0.55, '#68c47a', rand, {
      shadeHex: '#439655',
      hiHex: '#b4ebc0',
      layers: 3
    });
    paintGouacheDab(ctx, cx + 8, cy - 6, 24, 13, -0.28, '#7ad489', rand, {
      shadeHex: '#4fa862',
      hiHex: '#c6f5ce',
      layers: 3
    });
    paintBrushStroke(ctx, cx - 22, cy + 12, cx + 2, cy - 2, 2.4, 'rgba(222, 249, 206, 0.85)', rand, 0.9);
    paintBrushStroke(ctx, cx - 8, cy + 2, cx + 24, cy - 11, 2.4, 'rgba(222, 249, 206, 0.85)', rand, 0.9);
  } else if (toppingId === 'lemon') {
    // Sunny half-wheel lemon slice with creamy pith crescent
    ctx.save();
    ctx.translate(cx, cy + 10);
    ctx.rotate(-0.12);
    // Soft blue-gray shadow
    ctx.fillStyle = 'rgba(130, 158, 175, 0.24)';
    ctx.beginPath();
    ctx.arc(4, 4, 34, Math.PI, 0);
    ctx.closePath();
    ctx.fill();

    // Creamy white rind
    ctx.fillStyle = 'rgba(252, 246, 214, 0.96)';
    ctx.beginPath();
    ctx.arc(0, 0, 34, Math.PI * 1.02, -0.02);
    ctx.closePath();
    ctx.fill();

    // Sunny yellow pulp
    ctx.fillStyle = 'rgba(249, 224, 88, 0.95)';
    ctx.beginPath();
    ctx.arc(0, -1, 27, Math.PI * 1.03, -0.03);
    ctx.closePath();
    ctx.fill();

    // Delicate pale segment lines
    for (let i = 1; i <= 4; i++) {
      const a = Math.PI + (i / 5) * Math.PI;
      paintBrushStroke(ctx, 0, -2, Math.cos(a) * 26, Math.sin(a) * 26 - 2, 2.2, 'rgba(255, 250, 218, 0.78)', rand, 0.7);
    }
    ctx.restore();
  } else if (toppingId === 'kiwi') {
    // Vibrant emerald kiwi half-slice with pale core & dark painted seed dots
    ctx.save();
    ctx.translate(cx, cy + 11);
    ctx.rotate(-0.08);
    ctx.fillStyle = 'rgba(92, 148, 138, 0.24)';
    ctx.beginPath();
    ctx.arc(3, 4, 34, Math.PI, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(116, 198, 66, 0.96)';
    ctx.beginPath();
    ctx.arc(0, 0, 34, Math.PI * 1.02, -0.02);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(148, 218, 92, 0.85)';
    ctx.beginPath();
    ctx.arc(0, -1, 26, Math.PI * 1.03, -0.03);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(232, 244, 174, 0.95)';
    ctx.beginPath();
    ctx.arc(0, -2, 12, Math.PI, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(48, 42, 24, 0.88)';
    for (let i = 1; i <= 6; i++) {
      const a = Math.PI + (i / 7) * Math.PI;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 18, Math.sin(a) * 18 - 2, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (toppingId === 'citrus') {
    // Plump coral-tangerine orange crescent
    paintGouacheDab(ctx, cx, cy + 2, 31, 18, -0.25, '#f68d4b', rand, {
      shadeHex: '#dc622c',
      hiHex: '#ffd1a3',
      jitter: 0.14,
      layers: 4
    });
    paintBrushStroke(ctx, cx - 18, cy + 4, cx + 16, cy - 7, 3.2, 'rgba(255, 228, 196, 0.72)', rand, 1.4);
  } else if (toppingId === 'jelly_cube') {
    // Two translucent honey-coconut cubes
    paintGouacheDab(ctx, cx + 9, cy - 9, 17, 16, 0.25, '#f4ebd0', rand, {
      shadeHex: '#d9ccb0',
      hiHex: '#ffffff',
      jitter: 0.1,
      layers: 3
    });
    paintGouacheDab(ctx, cx - 9, cy + 8, 19, 18, -0.15, '#f9f4e4', rand, {
      shadeHex: '#e2d7be',
      hiHex: '#ffffff',
      jitter: 0.1,
      layers: 3
    });
  } else if (toppingId === 'cherry') {
    // Plump rose-ruby cherry with curved green stem
    paintBrushStroke(ctx, cx + 2, cy - 12, cx + 16, cy - 32, 3.2, 'rgba(110, 146, 98, 0.88)', rand, 2.2);
    paintGouacheDab(ctx, cx - 2, cy + 7, 23, 21, -0.2, '#eb5c7e', rand, {
      shadeHex: '#c73a5e',
      hiHex: '#ffd6e1',
      jitter: 0.12,
      layers: 4,
      hiAlpha: 0.85
    });
    ctx.fillStyle = 'rgba(255, 248, 250, 0.9)';
    ctx.beginPath();
    ctx.arc(cx - 10, cy, 4.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (toppingId === 'cream_puff') {
    // Duo of golden sweet-potato & lilac taro balls
    paintGouacheDab(ctx, cx + 12, cy - 7, 17, 14, 0.2, '#ceb6eb', rand, {
      shadeHex: '#a387c7',
      hiHex: '#efe4fc',
      jitter: 0.12,
      layers: 3
    });
    paintGouacheDab(ctx, cx - 10, cy + 8, 18, 15, -0.15, '#f4d37c', rand, {
      shadeHex: '#d3ab55',
      hiHex: '#fff3c4',
      jitter: 0.12,
      layers: 3
    });
  } else if (toppingId === 'pudding') {
    // Plump custard dome with glossy warm caramel glaze hat
    paintGouacheDab(ctx, cx, cy + 7, 29, 20, -0.04, '#f8e678', rand, {
      shadeHex: '#dec052',
      hiHex: '#fff9c4',
      jitter: 0.10,
      layers: 4
    });
    paintGouacheDab(ctx, cx, cy - 10, 22, 10, -0.06, '#d98a42', rand, {
      shadeHex: '#b36125',
      hiHex: '#f9c282',
      jitter: 0.14,
      layers: 3,
      noShadow: true,
      hiAlpha: 0.82
    });
  } else if (toppingId === 'jelly') {
    // Bouncy translucent lime-mint & peach-apricot jelly cubes
    paintGouacheDab(ctx, cx + 10, cy - 8, 17, 15, 0.22, '#f7a588', rand, {
      shadeHex: '#de765b',
      hiHex: '#fff0ea',
      jitter: 0.10,
      layers: 3
    });
    paintGouacheDab(ctx, cx - 9, cy + 8, 19, 17, -0.15, '#7de06b', rand, {
      shadeHex: '#4ab252',
      hiHex: '#e6fce0',
      jitter: 0.10,
      layers: 3
    });
  } else if (toppingId === 'taro_paste') {
    // Creamy lilac taro paste ice-cream scoop with ruffled base & pale specks
    paintGouacheDab(ctx, cx, cy + 3, 27, 23, -0.1, '#cbb3eb', rand, {
      shadeHex: '#9d82c6',
      hiHex: '#f1e7fd',
      jitter: 0.18,
      layers: 5
    });
    ctx.fillStyle = 'rgba(247, 240, 255, 0.78)';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(cx + (rand() - 0.5) * 28, cy + (rand() - 0.5) * 22, 1.4 + rand() * 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (toppingId === 'nata_coco') {
    // Trio of milky-ivory translucent nata de coco cubes
    paintGouacheDab(ctx, cx + 11, cy - 10, 14, 13, 0.25, '#f4f5eb', rand, {
      shadeHex: '#d5dad0',
      hiHex: '#ffffff',
      jitter: 0.08,
      layers: 3
    });
    paintGouacheDab(ctx, cx - 12, cy + 2, 15, 13, -0.18, '#fafaf2', rand, {
      shadeHex: '#dce0d5',
      hiHex: '#ffffff',
      jitter: 0.08,
      layers: 3
    });
    paintGouacheDab(ctx, cx + 5, cy + 12, 15, 12, 0.12, '#f6f7ee', rand, {
      shadeHex: '#d8ddd2',
      hiHex: '#ffffff',
      jitter: 0.08,
      layers: 3
    });
  } else if (toppingId === 'popping_candy') {
    // Colorful pastel crystal shards + bursting 4-point crackle stars!
    const shards = [
      { x: cx - 12, y: cy + 8, c: '#ff9cc6', s: '#db6e9c', r: -0.4 },
      { x: cx + 10, y: cy + 9, c: '#86e2f8', s: '#50b4cf', r: 0.35 },
      { x: cx - 1, y: cy - 3, c: '#8ef0c4', s: '#52bd8f', r: 0.15 },
      { x: cx + 13, y: cy - 10, c: '#fff07c', s: '#d6be45', r: -0.2 }
    ];
    for (const sh of shards) {
      paintGouacheDab(ctx, sh.x, sh.y, 12, 9, sh.r, sh.c, rand, {
        shadeHex: sh.s,
        hiHex: '#ffffff',
        jitter: 0.24,
        layers: 2
      });
    }
    const drawMiniStar = (sx, sy, rad) => {
      ctx.fillStyle = 'rgba(255, 253, 244, 0.96)';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? rad : rad * 0.28;
        const px = sx + Math.cos(a) * r;
        const py = sy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    };
    drawMiniStar(cx - 19, cy - 15, 9);
    drawMiniStar(cx + 21, cy + 2, 7.5);
    drawMiniStar(cx - 2, cy - 23, 8);
  } else if (toppingId === 'shiratama') {
    // Soft plump pearl-white mochi ball
    paintGouacheDab(ctx, cx, cy + 3, 25, 20, -0.1, '#f8f2f3', rand, {
      shadeHex: '#dcccd1',
      hiHex: '#ffffff',
      jitter: 0.11,
      layers: 4,
      hiAlpha: 0.88
    });
  } else {
    // Boba: 3 glossy caramel-espresso pearls
    const drawPearl = (px, py, r) => {
      paintGouacheDab(ctx, px, py, r, r * 0.95, 0, '#784e3d', rand, {
        shadeHex: '#4f3128',
        hiHex: '#d89b6e',
        jitter: 0.1,
        layers: 3,
        hiAlpha: 0.75
      });
      ctx.fillStyle = 'rgba(255, 242, 226, 0.85)';
      ctx.beginPath();
      ctx.arc(px - r * 0.34, py - r * 0.34, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    };
    drawPearl(cx, cy - 13, 12.5);
    drawPearl(cx - 14, cy + 10, 13);
    drawPearl(cx + 14, cy + 11, 12.5);
  }

  applyColdPressGrain(ctx, size, size, rand, { grainAmp: 18, fleckCount: 3 });
}

export function renderBrushPillCanvas(canvas, tintHex = '#e6dfd0') {
  const w = 156;
  const h = 54;
  const ctx = paintingContext(canvas, w, h);

  const rand = mulberry32(hashSeed(`pill_${tintHex}`));
  const base = hexToRgb(tintHex);
  const darker = shiftRgb(tintHex, -0.14, 0.12);

  // Feathered horizontal brush wash strokes
  for (let i = 0; i < 4; i++) {
    const y = h * (0.44 + (rand() - 0.5) * 0.16);
    const pad = 12 + rand() * 8;
    paintBrushStroke(
      ctx,
      pad,
      y,
      w - pad,
      y + (rand() - 0.5) * 4,
      20 + rand() * 8,
      rgbaStr(i === 0 ? darker : base, 0.36 + rand() * 0.2),
      rand,
      2.0
    );
  }

  applyColdPressGrain(ctx, w, h, rand, { grainAmp: 22, fleckCount: 2 });
}

export function renderBrushDivider(canvas) {
  const w = 280;
  const h = 18;
  const ctx = paintingContext(canvas, w, h);

  const rand = mulberry32(hashSeed('brush_divider'));
  paintBrushStroke(
    ctx,
    12,
    h * 0.52,
    w - 12,
    h * 0.48,
    2.6,
    'rgba(92, 84, 72, 0.22)',
    rand,
    2.2
  );
  paintBrushStroke(
    ctx,
    38,
    h * 0.46,
    w - 28,
    h * 0.54,
    1.5,
    'rgba(92, 84, 72, 0.15)',
    rand,
    1.5
  );
  applyColdPressGrain(ctx, w, h, rand, { grainAmp: 16, fleckCount: 0 });
}

export function renderActiveHaloSVG() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.classList.add('swatch-halo');

  // Hand-drawn loose pencil circle loop
  const ring = document.createElementNS(ns, 'path');
  ring.setAttribute(
    'd',
    'M32 6 C47 5, 58 17, 57 32 C56 47, 45 58, 30 57 C15 56, 6 44, 7 29 C8 16, 18 7, 33 8'
  );
  ring.setAttribute('fill', 'none');
  ring.setAttribute('stroke', 'rgba(68, 62, 52, 0.52)');
  ring.setAttribute('stroke-width', '2.1');
  ring.setAttribute('stroke-linecap', 'round');
  ring.setAttribute('stroke-dasharray', '6 4');

  // Tiny hand-drawn 4-point star at upper-right
  const star = document.createElementNS(ns, 'path');
  star.setAttribute('d', 'M52 7 L53.6 11.4 L58 13 L53.6 14.6 L52 19 L50.4 14.6 L46 13 L50.4 11.4 Z');
  star.setAttribute('fill', '#fcfbf5');
  star.setAttribute('stroke', '#3b352d');
  star.setAttribute('stroke-width', '1.2');
  star.setAttribute('stroke-linejoin', 'round');

  svg.append(ring, star);
  return svg;
}

export function renderTitleWashCanvas(canvas) {
  const w = 340;
  const h = 92;
  const ctx = paintingContext(canvas, w, h);

  const rand = mulberry32(hashSeed('entry_title_wash'));
  paintBrushStroke(ctx, 26, h * 0.56, w - 28, h * 0.48, 34, 'rgba(217, 239, 230, 0.70)', rand, 3.2);
  paintBrushStroke(ctx, 42, h * 0.48, w - 42, h * 0.54, 24, 'rgba(243, 236, 200, 0.58)', rand, 2.6);
  paintBrushStroke(ctx, 18, h * 0.58, w - 64, h * 0.50, 14, 'rgba(202, 234, 222, 0.48)', rand, 2.2);

  applyColdPressGrain(ctx, w, h, rand, { grainAmp: 14, fleckCount: 4, dryEdge: true });
}

export function renderPigmentStripCanvas(canvas) {
  const w = 220;
  const h = 38;
  const ctx = paintingContext(canvas, w, h);

  const rand = mulberry32(hashSeed('entry_pigment_strip'));
  const palette = ['#f6c8d5', '#c99364', '#9ad482', '#7ae2e8', '#cfa0f2'];
  const startX = 28;
  const stepX = 41;

  palette.forEach((hex, idx) => {
    const cx = startX + idx * stepX + (rand() - 0.5) * 3;
    const cy = h * 0.52 + (rand() - 0.5) * 3;
    const angle = (rand() - 0.5) * 0.6;
    paintGouacheDab(ctx, cx, cy, 13.5, 9.5, angle, hex, rand, {
      jitter: 0.19,
      layers: 3,
      hiAlpha: 0.55,
      noShadow: true
    });
  });

  applyColdPressGrain(ctx, w, h, rand, { grainAmp: 15, fleckCount: 5, dryEdge: true });
}

export function renderEntryCtaBrushCanvas(canvas, tintHex = '#88dac3') {
  const w = 320;
  const h = 104;
  const ctx = paintingContext(canvas, w, h);

  const rand = mulberry32(hashSeed(`entry_cta_${tintHex}`));
  const baseRgb = hexToRgb(tintHex);
  const shadowRgb = shiftRgb(tintHex, -0.26, 0.34);
  const deepRgb = shiftRgb(tintHex, -0.14, 0.16);
  const warmRidge = { r: 249, g: 247, b: 237 };

  // Soft pigment under-wash shadow shifted slightly bottom-right
  paintBrushStroke(ctx, 28, h * 0.56, w - 24, h * 0.54, 48, rgbaStr(shadowRgb, 0.28), rand, 3.2);

  // Five overlapping impasto mint-jade brush strokes
  for (let i = 0; i < 5; i++) {
    const padL = 22 + rand() * 14;
    const padR = w - 22 - rand() * 14;
    const y1 = h * (0.44 + (rand() - 0.5) * 0.14);
    const y2 = h * (0.48 + (rand() - 0.5) * 0.14);
    const col = i === 0 ? deepRgb : baseRgb;
    paintBrushStroke(ctx, padL, y1, padR, y2, 34 + rand() * 10, rgbaStr(col, 0.58 + i * 0.06), rand, 2.8);
  }

  // Impasto warm cream highlight ridge across upper-left crest
  paintBrushStroke(ctx, 42, h * 0.33, w - 76, h * 0.30, 8.5, rgbaStr(warmRidge, 0.55), rand, 1.8);
  paintBrushStroke(ctx, 64, h * 0.38, w - 108, h * 0.35, 4.5, rgbaStr(warmRidge, 0.42), rand, 1.4);

  applyColdPressGrain(ctx, w, h, rand, { grainAmp: 17, fleckCount: 5, dryEdge: true });
}

export function renderEmptyGlassMiniIcon(canvas) {
  const size = 112;
  const ctx = paintingContext(canvas, size, size);

  const rand = mulberry32(hashSeed('starter_empty_cup'));
  const cx = size * 0.5;

  // Delicate sky-mint cup wash shadow on paper
  drawOrganicBlob(ctx, cx + 4, 86, 26, 7, 0.02, rand, 0.1);
  ctx.fillStyle = 'rgba(130, 168, 178, 0.24)';
  ctx.fill();

  // Translucent frosted glass trapezoid silhouette painted softly
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(28, 30);
  ctx.lineTo(84, 30);
  ctx.lineTo(75, 80);
  ctx.quadraticCurveTo(56, 88, 37, 80);
  ctx.closePath();
  const bodyGrad = ctx.createLinearGradient(28, 30, 84, 86);
  bodyGrad.addColorStop(0, 'rgba(218, 240, 236, 0.72)');
  bodyGrad.addColorStop(0.55, 'rgba(196, 228, 224, 0.48)');
  bodyGrad.addColorStop(1, 'rgba(174, 214, 212, 0.62)');
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Left & bottom subtle glass edge strokes
  ctx.strokeStyle = 'rgba(104, 138, 138, 0.42)';
  ctx.lineWidth = 2.0;
  ctx.stroke();
  ctx.restore();

  // Cream elliptical cup rim & upper-left impasto glass highlight
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, 30, 28, 8.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(246, 250, 248, 0.65)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(110, 145, 146, 0.46)';
  ctx.lineWidth = 2.0;
  ctx.stroke();
  ctx.restore();

  paintBrushStroke(ctx, 37, 42, 42, 74, 3.6, 'rgba(255, 253, 247, 0.78)', rand, 0.9);
  paintBrushStroke(ctx, 41, 79, 71, 79, 2.2, 'rgba(255, 253, 247, 0.56)', rand, 0.8);

  applyColdPressGrain(ctx, size, size, rand, { grainAmp: 15, fleckCount: 2, dryEdge: true });
}

export function renderCustomPaletteStripCanvas(canvas, hexColors = []) {
  const colors = hexColors.length > 0 ? hexColors.slice(0, 5) : ['#d8eee8'];
  const w = 220;
  const h = 40;
  const ctx = paintingContext(canvas, w, h);

  const rand = mulberry32(hashSeed(`custom_strip_${colors.join('_')}`));
  const stepX = Math.min(40, (w - 40) / Math.max(1, colors.length));
  const startX = 24;

  colors.forEach((hex, idx) => {
    const cx = startX + idx * stepX + (rand() - 0.5) * 3;
    const cy = h * 0.52 + (rand() - 0.5) * 3;
    const angle = (rand() - 0.5) * 0.5;
    paintGouacheDab(ctx, cx, cy, 13.0, 9.2, angle, hex, rand, {
      jitter: 0.18,
      layers: 3,
      hiAlpha: 0.52,
      noShadow: true
    });
  });

  applyColdPressGrain(ctx, w, h, rand, { grainAmp: 14, fleckCount: 3, dryEdge: true });
}

const CUP_ICON_PAINTINGS = {
  cup_bulky: {
    dab: [4, 29, 25, -0.08, '#d4ebe6', 0.4],
    body: [['M', 28, 34], ['L', 84, 34], ['L', 79, 56], ['L', 71, 82], ['L', 41, 82], ['L', 33, 56], ['Z']],
    fill: 'rgba(222, 244, 240, 0.72)', width: 2.6,
    strokes: [[45, 39, 48, 79, 1.8, 'rgba(90, 120, 118, 0.45)', 0.6], [67, 39, 64, 79, 1.8, 'rgba(255, 253, 248, 0.8)', 0.6]],
    rim: [34, 28, 7.5], rimFill: 'rgba(248, 252, 250, 0.75)', rimWidth: 2.3
  },
  cup_deli: {
    dab: [5, 29, 24, 0.1, '#f4d9e2', 0.4],
    body: [['M', 26, 38], ['L', 86, 38], ['L', 75, 76], ['Q', 56, 86, 37, 76], ['Z']],
    fill: 'rgba(250, 224, 232, 0.72)', width: 2.6,
    rim: [38, 30, 8.5], rimFill: 'rgba(255, 248, 250, 0.78)', rimWidth: 2.3,
    after: [[37, 48, 43, 73, 3.2, 'rgba(255, 253, 249, 0.85)', 0.6]]
  },
  cup_tulip: {
    dab: [2, 26, 28, -0.04, '#f3d4d8', 0.42],
    body: [['M', 35, 24], ['Q', 30, 48, 33, 62], ['Q', 38, 76, 48, 82], ['Q', 36, 86, 37, 91], ['L', 75, 91], ['Q', 76, 86, 64, 82], ['Q', 74, 76, 79, 62], ['Q', 82, 48, 77, 24], ['Z']],
    fill: 'rgba(249, 224, 242, 0.72)', width: 2.5,
    strokes: [[44, 34, 46, 72, 1.8, 'rgba(255, 253, 249, 0.85)', 0.5], [56, 32, 56, 74, 1.5, 'rgba(130, 112, 146, 0.38)', 0.5], [68, 34, 66, 72, 1.7, 'rgba(130, 112, 146, 0.34)', 0.5]],
    rim: [24, 21, 5.8], rimFill: 'rgba(255, 249, 252, 0.78)', rimWidth: 2.2
  },
  cup_jar: {
    dab: [4, 29, 26, 0.04, '#dbe7cc', 0.42],
    body: [['M', 39, 31], ['Q', 37, 42, 31, 52], ['Q', 25, 68, 34, 81], ['Q', 56, 89, 78, 81], ['Q', 87, 68, 81, 52], ['Q', 75, 42, 73, 31], ['Z']],
    fill: 'rgba(237, 245, 224, 0.74)', width: 2.6,
    rim: [31, 19, 6.2], rimFill: 'rgba(252, 253, 246, 0.85)', rimWidth: 2.4,
    after: [[35, 56, 39, 75, 3.4, 'rgba(255, 254, 249, 0.88)', 0.6]]
  },
  cup_coupe: {
    dab: [2, 30, 26, -0.06, '#f5ddb8', 0.42],
    body: [['M', 22, 30], ['Q', 23, 58, 49, 71], ['Q', 51, 78, 36, 86], ['L', 76, 86], ['Q', 61, 78, 63, 71], ['Q', 89, 58, 90, 30], ['Z']],
    fill: 'rgba(252, 238, 214, 0.74)', width: 2.5,
    strokes: [[34, 40, 44, 63, 1.8, 'rgba(255, 253, 248, 0.88)', 0.5], [56, 39, 56, 65, 1.5, 'rgba(155, 118, 86, 0.34)', 0.5], [76, 40, 66, 63, 1.6, 'rgba(155, 118, 86, 0.30)', 0.5]],
    rim: [30, 34, 7.5], rimFill: 'rgba(255, 251, 242, 0.80)', rimWidth: 2.2
  },
  cup_ribbed: {
    dab: [4, 28, 27, 0.04, '#e4d2bc', 0.42],
    body: [['M', 33, 25], ['L', 79, 25], ['L', 77, 65], ['Q', 72, 70, 71, 75], ['L', 69, 86], ['Q', 56, 90, 43, 86], ['L', 41, 75], ['Q', 40, 70, 35, 65], ['Z']],
    fill: 'rgba(244, 232, 216, 0.74)', width: 2.5,
    strokes: [[43, 33, 44, 63, 1.8, 'rgba(255, 253, 249, 0.88)', 0.45], [52, 33, 52, 64, 1.4, 'rgba(132, 108, 86, 0.36)', 0.45], [61, 33, 61, 64, 1.4, 'rgba(132, 108, 86, 0.34)', 0.45], [70, 33, 69, 63, 1.5, 'rgba(132, 108, 86, 0.30)', 0.45]],
    rim: [25, 23, 6.2], rimFill: 'rgba(255, 250, 244, 0.80)', rimWidth: 2.2
  },
  cup_goblet: {
    dab: [2, 29, 28, -0.05, '#c8cbf2', 0.44],
    body: [['M', 28, 25], ['L', 35, 51], ['L', 48, 66], ['L', 46, 77], ['L', 36, 87], ['L', 76, 87], ['L', 66, 77], ['L', 64, 66], ['L', 77, 51], ['L', 84, 25], ['Z']],
    fill: 'rgba(222, 226, 252, 0.74)', width: 2.5,
    strokes: [[43, 32, 51, 64, 1.7, 'rgba(255, 254, 255, 0.90)', 0.45], [69, 32, 61, 64, 1.6, 'rgba(92, 98, 168, 0.42)', 0.45]],
    rim: [25, 28, 6.8], rimFill: 'rgba(246, 248, 255, 0.82)', rimWidth: 2.2
  },
  cup_bubble: {
    dab: [3, 30, 27, 0.05, '#f8c6da', 0.44],
    body: [['M', 34, 26], ['Q', 22, 41, 37, 54], ['Q', 22, 70, 36, 85], ['Q', 56, 91, 76, 85], ['Q', 90, 70, 75, 54], ['Q', 90, 41, 78, 26], ['Z']],
    fill: 'rgba(252, 224, 236, 0.74)', width: 2.5,
    strokes: [[35, 38, 39, 49, 2.8, 'rgba(255, 254, 252, 0.88)', 0.55], [34, 64, 39, 78, 3, 'rgba(255, 254, 252, 0.88)', 0.55]],
    rim: [26, 22, 6], rimFill: 'rgba(255, 248, 252, 0.82)', rimWidth: 2.2
  },
  cup_chalice: {
    dab: [2, 32, 24, -0.04, '#fce0b2', 0.44],
    body: [['M', 18, 34], ['Q', 22, 58, 46, 69], ['Q', 48, 78, 36, 86], ['L', 76, 86], ['Q', 64, 78, 66, 69], ['Q', 90, 58, 94, 34], ['Z']],
    fill: 'rgba(255, 236, 204, 0.76)', width: 2.5,
    strokes: [[31, 44, 42, 64, 1.8, 'rgba(255, 254, 248, 0.90)', 0.5], [56, 43, 56, 65, 1.5, 'rgba(180, 108, 62, 0.34)', 0.5], [81, 44, 70, 64, 1.6, 'rgba(180, 108, 62, 0.30)', 0.5]],
    rim: [34, 38, 8.2], rimFill: 'rgba(255, 250, 238, 0.82)', rimWidth: 2.2
  },
  cup_square: {
    dab: [2, 30, 27, 0.04, '#baeef5', 0.44],
    body: [['M', 28, 31], ['L', 31, 80], ['Q', 44, 87, 58, 86], ['Q', 72, 85, 81, 78], ['L', 84, 29], ['Q', 71, 35, 58, 35], ['Q', 43, 35, 28, 31], ['Z']],
    fill: 'rgba(220, 247, 252, 0.76)', width: 2.5,
    strokes: [[58, 37, 58, 84, 2.2, 'rgba(255, 254, 252, 0.92)', 0.5], [33, 39, 35, 73, 2.4, 'rgba(255, 254, 252, 0.84)', 0.5], [35, 78, 77, 76, 3.2, 'rgba(255, 253, 248, 0.88)', 0.45]],
    rimPath: [['M', 28, 31], ['Q', 42, 23, 56, 23], ['Q', 70, 23, 84, 29], ['Q', 71, 35, 58, 35], ['Q', 43, 35, 28, 31], ['Z']],
    rimFill: 'rgba(244, 253, 255, 0.84)', rimWidth: 2.2
  }
};

function paintCupIcon(ctx, spec, rand, cx, cy, ink) {
  const trace = (commands) => {
    const methods = { M: 'moveTo', L: 'lineTo', Q: 'quadraticCurveTo', Z: 'closePath' };
    for (const [command, ...args] of commands) ctx[methods[command]](...args);
  };
  const strokes = (items = []) => {
    for (const [x1, y1, x2, y2, width, color, jitter] of items) {
      paintBrushStroke(ctx, x1, y1, x2, y2, width, color, rand, jitter);
    }
  };
  const [dy, rx, ry, angle, color, hiAlpha] = spec.dab;
  paintGouacheDab(ctx, cx, cy + dy, rx, ry, angle, color, rand, { noShadow: true, hiAlpha });
  ctx.save();
  ctx.beginPath();
  trace(spec.body);
  fillAndStroke(ctx, spec.fill, ink, spec.width, 'round');
  strokes(spec.strokes);
  ctx.beginPath();
  if (spec.rimPath) trace(spec.rimPath);
  else ctx.ellipse(cx, ...spec.rim, 0, 0, Math.PI * 2);
  fillAndStroke(ctx, spec.rimFill, ink, spec.rimWidth);
  ctx.restore();
  strokes(spec.after);
  applyColdPressGrain(ctx, 112, 112, rand, { grainAmp: 15, fleckCount: 2 });
}

export function renderToolIconCanvas(canvas, toolId) {
  const size = 112;
  const ctx = paintingContext(canvas, size, size);

  const rand = mulberry32(hashSeed(`tool_${toolId}`));
  const cx = size * 0.5;
  const cy = size * 0.5;
  const ink = 'rgba(59, 53, 45, 0.78)';

  if (Object.hasOwn(CUP_ICON_PAINTINGS, toolId)) {
    paintCupIcon(ctx, CUP_ICON_PAINTINGS[toolId], rand, cx, cy, ink);
    return;
  }

  if (toolId === 'stir') {
    // Soft aqua swirl pool & tilted glass rod with rose finial bead
    paintGouacheDab(ctx, cx, cy + 12, 31, 20, -0.05, '#c9efe7', rand, { noShadow: true, hiAlpha: 0.42 });
    ctx.save();
    ctx.strokeStyle = 'rgba(65, 132, 128, 0.62)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, 72, 24, 0.25, Math.PI * 1.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, 72, 13, Math.PI * 1.1, Math.PI * 2.05);
    ctx.stroke();
    ctx.restore();

    // Tilted frosted rod & finial sphere
    paintBrushStroke(ctx, 73, 25, 47, 79, 8.5, 'rgba(232, 248, 245, 0.92)', rand, 0.5);
    paintBrushStroke(ctx, 73, 25, 47, 79, 2.6, ink, rand, 0.5);
    paintBrushStroke(ctx, 70, 27, 49, 71, 2.5, 'rgba(255, 254, 250, 0.9)', rand, 0.4);
    paintGouacheDab(ctx, 74, 24, 9.5, 9.5, 0.2, '#f5c2d6', rand, { layers: 3, noShadow: true });
    ctx.save();
    ctx.beginPath();
    ctx.arc(74, 24, 9.2, 0, Math.PI * 2);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();
    applyColdPressGrain(ctx, size, size, rand, { grainAmp: 14, fleckCount: 2 });
    return;
  }

  if (toolId === 'shake') {
    paintGouacheDab(ctx, cx, cy + 4, 28, 24, -0.2, '#f4e0c2', rand, { noShadow: true, hiAlpha: 0.42 });
    // Tilted mini cup silhouette
    ctx.save();
    ctx.translate(cx, cy + 2);
    ctx.rotate(-0.24);
    ctx.beginPath();
    ctx.moveTo(-18, -18);
    ctx.lineTo(18, -18);
    ctx.lineTo(13, 18);
    ctx.quadraticCurveTo(0, 23, -13, 18);
    ctx.closePath();
    ctx.fillStyle = 'rgba(252, 244, 224, 0.85)';
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    // Motion arcs on left and right
    ctx.save();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx - 22, cy - 2, 16, Math.PI * 0.72, Math.PI * 1.28);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 22, cy + 4, 16, -Math.PI * 0.28, Math.PI * 0.28);
    ctx.stroke();
    ctx.restore();
    applyColdPressGrain(ctx, size, size, rand, { grainAmp: 14, fleckCount: 2 });
    return;
  }

  if (toolId === 'clear') {
    paintGouacheDab(ctx, cx, cy + 3, 30, 22, 0.08, '#efd6d4', rand, { noShadow: true, hiAlpha: 0.42 });
    // Faint outgoing left cup outline + crisp fresh right cup + leftward bump arrow
    ctx.save();
    ctx.strokeStyle = 'rgba(92, 82, 74, 0.36)';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(22, 42);
    ctx.lineTo(44, 42);
    ctx.lineTo(40, 72);
    ctx.lineTo(26, 72);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(52, 36);
    ctx.lineTo(84, 36);
    ctx.lineTo(78, 75);
    ctx.lineTo(58, 75);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 250, 248, 0.86)';
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Leftward gentle push arrow
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(64, 56);
    ctx.lineTo(35, 56);
    ctx.moveTo(42, 49);
    ctx.lineTo(34, 56);
    ctx.lineTo(42, 63);
    ctx.stroke();
    ctx.restore();
    applyColdPressGrain(ctx, size, size, rand, { grainAmp: 14, fleckCount: 2 });
    return;
  }

  if (toolId === 'expand') {
    paintGouacheDab(ctx, cx, cy, 30, 18, 0, '#e0efe8', rand, { noShadow: true, layers: 3, hiAlpha: 0.3 });
    paintGouacheDab(ctx, 32, cy + 2, 10, 9.5, 0.2, '#f4b5c8', rand, { noShadow: true, layers: 3 });
    paintGouacheDab(ctx, 56, cy - 2, 10, 9.5, -0.1, '#92deb0', rand, { noShadow: true, layers: 3 });
    paintGouacheDab(ctx, 80, cy + 2, 10, 9.5, 0.15, '#89dbe4', rand, { noShadow: true, layers: 3 });
    applyColdPressGrain(ctx, size, size, rand, { grainAmp: 15, fleckCount: 2 });
    return;
  }

  if (toolId === 'collapse') {
    paintGouacheDab(ctx, cx, cy, 28, 18, -0.05, '#dcece4', rand, { noShadow: true, layers: 3, hiAlpha: 0.35 });
    ctx.save();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(38, 63);
    ctx.lineTo(56, 45);
    ctx.lineTo(74, 63);
    ctx.stroke();
    ctx.restore();
    applyColdPressGrain(ctx, size, size, rand, { grainAmp: 14, fleckCount: 1 });
    return;
  }

  if (toolId === 'sound_on' || toolId === 'sound_off') {
    const wash = toolId === 'sound_on' ? '#e7efe2' : '#e6e2da';
    paintGouacheDab(ctx, cx, cy, 28, 26, 0.1, wash, rand, { noShadow: true, layers: 3, hiAlpha: 0.35 });
    ctx.save();
    ctx.strokeStyle = ink;
    ctx.fillStyle = 'rgba(252, 249, 241, 0.84)';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    ctx.beginPath();
    ctx.moveTo(28, 48);
    ctx.lineTo(40, 48);
    ctx.lineTo(57, 33);
    ctx.lineTo(57, 79);
    ctx.lineTo(40, 64);
    ctx.lineTo(28, 64);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (toolId === 'sound_on') {
      ctx.beginPath();
      ctx.arc(63, 56, 12, -0.75, 0.75);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(63, 56, 21, -0.78, 0.78);
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(130, 88, 78, 0.85)';
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.moveTo(28, 82);
      ctx.lineTo(84, 30);
      ctx.stroke();
    }
    ctx.restore();
    applyColdPressGrain(ctx, size, size, rand, { grainAmp: 14, fleckCount: 1 });
    return;
  }

  if (toolId === 'export') {
    paintGouacheDab(ctx, cx, cy, 29, 26, -0.05, '#dcecf2', rand, { noShadow: true, layers: 3, hiAlpha: 0.35 });
    ctx.save();
    ctx.fillStyle = 'rgba(252, 250, 244, 0.90)';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.rect(31, 28, 50, 56);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    paintGouacheDab(ctx, cx, 47, 13, 10, 0.1, '#9be2c4', rand, { noShadow: true, layers: 3 });

    ctx.save();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, 54);
    ctx.lineTo(cx, 74);
    ctx.moveTo(cx - 8, 66);
    ctx.lineTo(cx, 75);
    ctx.lineTo(cx + 8, 66);
    ctx.stroke();
    ctx.restore();
    applyColdPressGrain(ctx, size, size, rand, { grainAmp: 14, fleckCount: 1 });
    return;
  }

  if (toolId === 'cover') {
    paintGouacheDab(ctx, cx, cy, 30, 24, 0.08, '#efe5d2', rand, { noShadow: true, layers: 3, hiAlpha: 0.35 });
    ctx.save();
    ctx.fillStyle = 'rgba(252, 250, 243, 0.90)';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(26, 36);
    ctx.quadraticCurveTo(41, 31, 56, 38);
    ctx.quadraticCurveTo(71, 31, 86, 36);
    ctx.lineTo(86, 76);
    ctx.quadraticCurveTo(71, 71, 56, 78);
    ctx.quadraticCurveTo(41, 71, 26, 76);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(56, 38);
    ctx.lineTo(56, 78);
    ctx.stroke();
    ctx.restore();
    paintGouacheDab(ctx, 41, 55, 7, 7, 0.1, '#93e0c2', rand, { noShadow: true, layers: 2 });
    applyColdPressGrain(ctx, size, size, rand, { grainAmp: 14, fleckCount: 1 });
    return;
  }

  if (toolId === 'save_plus') {
    paintGouacheDab(ctx, cx, cy, 32, 32, 0.04, '#e5efe9', rand, { noShadow: true, layers: 4, hiAlpha: 0.4 });
    ctx.save();
    ctx.strokeStyle = 'rgba(72, 66, 56, 0.42)';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(24, 24, 64, 64);
    ctx.restore();

    paintBrushStroke(ctx, 42, cy, 70, cy, 4.2, ink, rand, 0.6);
    paintBrushStroke(ctx, cx, 42, cx, 70, 4.2, ink, rand, 0.6);
    applyColdPressGrain(ctx, size, size, rand, { grainAmp: 14, fleckCount: 2 });
    return;
  }

  if (toolId === 'entry_enter') {
    // Hand-drawn 4-point star + crisp right arrow for textless entry CTA
    ctx.save();
    ctx.strokeStyle = 'rgba(43, 58, 53, 0.88)';
    ctx.fillStyle = 'rgba(252, 251, 246, 0.92)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 4-point star on left
    ctx.beginPath();
    const sx = 34;
    const sy = 56;
    ctx.moveTo(sx, sy - 14);
    ctx.lineTo(sx + 4, sy - 4);
    ctx.lineTo(sx + 14, sy);
    ctx.lineTo(sx + 4, sy + 4);
    ctx.lineTo(sx, sy + 14);
    ctx.lineTo(sx - 4, sy + 4);
    ctx.lineTo(sx - 14, sy);
    ctx.lineTo(sx - 4, sy - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Flowing hand-drawn arrow pointing right
    ctx.beginPath();
    ctx.moveTo(54, 56);
    ctx.quadraticCurveTo(70, 54, 86, 56);
    ctx.moveTo(75, 44);
    ctx.lineTo(87, 56);
    ctx.lineTo(75, 68);
    ctx.stroke();
    ctx.restore();
  }
}
