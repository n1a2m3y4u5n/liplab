import fs from 'node:fs';
import path from 'node:path';

const OUT_ROOT = 'D:/work/liplab-next/_tools/design-lab/round5/logo3/v2';
const REV_DIR = path.join(OUT_ROOT, '_tool', 'rev');

const BRAND_BLUE = '#155DFC';
const INK = '#101828';
const WHITE = '#FFFFFF';

const fmt = (n) => Number(n.toFixed(2));
const rad = (deg) => (deg * Math.PI) / 180;

function ptOnCircle(cx, cy, r, deg) {
  return { x: cx + r * Math.cos(rad(deg)), y: cy + r * Math.sin(rad(deg)) };
}

function arcSegment(cx, cy, r, startDeg, endDeg, sweep = 1) {
  const s = ptOnCircle(cx, cy, r, startDeg);
  const e = ptOnCircle(cx, cy, r, endDeg);
  let delta = sweep === 1 ? endDeg - startDeg : startDeg - endDeg;
  while (delta < 0) delta += 360;
  while (delta > 360) delta -= 360;
  const largeArc = delta > 180 ? 1 : 0;
  return {
    start: s,
    end: e,
    d: `M ${fmt(s.x)} ${fmt(s.y)} A ${fmt(r)} ${fmt(r)} 0 ${largeArc} ${sweep} ${fmt(e.x)} ${fmt(e.y)}`,
  };
}

/**
 * Pure Geometric Builder — ZERO font paths!
 * Materials restricted strictly to: circles, semicircles, quarter-circle arcs,
 * and rounded-cap straight lines (stroke-linecap="round").
 * Optical rules built-in: horizontal strokes -7% thinner, curved/pointed +2.5% overshoot.
 */
class GeoBuilder {
  constructor(swV, hRatio = 0.93) {
    this.swV = swV;
    this.swH = +(swV * hRatio).toFixed(2);
    this.swM = +(swV * ((1 + hRatio) / 2)).toFixed(2);
    this.elems = [];
    this.circles = [];
    this.points = [];
  }

  addCircleGuide(cx, cy, r, label = '', labelDx = 4, labelDy = -4) {
    this.circles.push({ cx, cy, r, label, labelDx, labelDy });
  }

  vLine(x, y1, y2, colorRole = 'main') {
    this.elems.push({
      type: 'path',
      d: `M ${fmt(x)} ${fmt(y1)} L ${fmt(x)} ${fmt(y2)}`,
      sw: this.swV,
      colorRole,
    });
    this.points.push({ x, y: y1 }, { x, y: y2 });
  }

  hLine(x1, x2, y, colorRole = 'main') {
    this.elems.push({
      type: 'path',
      d: `M ${fmt(x1)} ${fmt(y)} L ${fmt(x2)} ${fmt(y)}`,
      sw: this.swH,
      colorRole,
    });
    this.points.push({ x: x1, y }, { x: x2, y });
  }

  diagLine(x1, y1, x2, y2, colorRole = 'main') {
    this.elems.push({
      type: 'path',
      d: `M ${fmt(x1)} ${fmt(y1)} L ${fmt(x2)} ${fmt(y2)}`,
      sw: +(this.swV * 0.97).toFixed(2),
      colorRole,
    });
    this.points.push({ x: x1, y: y1 }, { x: x2, y: y2 });
  }

  arc(cx, cy, r, startDeg, endDeg, sweep = 1, colorRole = 'main', swOverride = null, label = '', labelDx = 4, labelDy = -4) {
    const seg = arcSegment(cx, cy, r, startDeg, endDeg, sweep);
    this.elems.push({
      type: 'path',
      d: seg.d,
      sw: swOverride ?? this.swM,
      colorRole,
    });
    this.addCircleGuide(cx, cy, r, label, labelDx, labelDy);
    this.points.push(seg.start, seg.end);
  }

  render(colorMap) {
    return this.elems
      .map((el) => {
        const col = colorMap[el.colorRole] ?? colorMap.main;
        return `<path d="${el.d}" stroke="${col}" stroke-width="${fmt(el.sw)}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
      })
      .join('\n    ');
  }
}

/* ═══════════════════════════════════════════════════════════════════════
   3 ORIGINAL PURE-GEOMETRIC SYMBOLS (32×32 grid)
   ZERO overlap with refresh, sync, messenger bubble, Wi-Fi, Tailwind, wave, eye, or cartoon lips!
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * V2 Symbol 1 — 「입술 모노그램 L·B (Profile Lip-Monogram)」
 * 32×32 grid · sw = 3.8u · Shared radius R = 4.5u (matched across symbol, ㅂ, and L!)
 * Left 'L' stem with R=4.5u foot + two stacked right-facing R=4.5u lip semicircles separated
 * by a tight, confident 7u open speaking channel (3.2u clear air) — L+B (LipLab) + profile speaking lips.
 */
function buildSymbol1Geo(sw = 3.8) {
  const g = new GeoBuilder(sw, 0.93);
  const R = 4.5;
  // Upper lip loop (y: 3..12, center (20.5, 7.5), R = 4.5u)
  g.hLine(12, 20.5, 3, 'symbol');
  g.arc(20.5, 7.5, R, 270, 90, 1, 'symbol', g.swM, 'R=4.5', -24, 3);
  g.hLine(12, 20.5, 12, 'symbol');

  // Lower 'L' stem + lower lip loop (y: 19..28, centers (10.5, 23.5) & (20.5, 23.5), R = 4.5u)
  g.vLine(6, 3, 23.5, 'symbol');
  g.arc(10.5, 23.5, R, 180, 90, 0, 'symbol', g.swM, 'R=4.5', 3, -5);
  g.hLine(10.5, 20.5, 28, 'symbol');
  g.arc(20.5, 23.5, R, 90, 270, 0, 'symbol', g.swM);
  g.hLine(12, 20.5, 19, 'symbol');

  return g;
}

/**
 * V2 Symbol 2 — 「열린 입술 ㅂ (Bilabial Resonance Portal)」
 * 32×32 grid · sw = 4.0u · Shared radius R = 5u (EXACT match with '립랩' ㅂ lower arcs!)
 * Monumental open-top architectural ㅂ vessel (R=5u Q-arcs) bridged by an EXACT 90° quarter-circle
 * upper-lip arch (center (16, 26), R=10√2) framing a bold, open vocal resonance chamber inside ㅂ.
 * Zero cute emoji, zero speech bubble, zero wave, zero rounded-square box!
 */
function buildSymbol2Geo(sw = 4.0) {
  const g = new GeoBuilder(sw, 0.93);
  const R = 5;
  // Outer architectural ㅂ vessel: x: 6..26, y: 6..27, lower Q-arc centers (11, 22) & (21, 22)
  g.vLine(6, 6, 22, 'symbol');
  g.arc(11, 22, R, 180, 90, 0, 'symbol', g.swM, 'R=5', 4, -4);
  g.hLine(11, 21, 27, 'symbol');
  g.arc(21, 22, R, 0, 90, 1, 'symbol', g.swM);
  g.vLine(26, 6, 22, 'symbol');

  // Exact 90° quarter-circle upper-lip arch spanning (6, 16) -> peak (16, 11.86) -> (26, 16)
  // Center sits on EXACT integer grid point (16, 26), radius R = 10√2 ≈ 14.14!
  const Rarch = Math.hypot(10, 10);
  g.arc(16, 26, Rarch, 225, 315, 1, 'symbol', g.swM, 'R=10√2', -16, -24);

  return g;
}

/**
 * V2 Symbol 3 — 「입술 그릇 · 소리 돔 (Lip Cradle & Vocal Dome)」
 * 32×32 grid · sw = 3.6u · Shared radius R = 6u (EXACT match with ㅂ lower arcs & P/B bowls!)
 * Deep Ink (#101828) left L-stem curving into an R=6u lower lip cradle + ONE Brand Blue (#155DFC)
 * R=6u semicircle vocal dome with mathematically equal 4.4u horizontal & vertical air gaps!
 */
function buildSymbol3Geo(sw = 3.6) {
  const g = new GeoBuilder(sw, 0.93);
  const R = 6;
  // Deep Ink L-cradle: (6,6)->(6,20) -> R=6 Q-arc -> (12,26)->(20,26) -> R=6 Q-arc -> (26,20)
  g.vLine(6, 6, 20, 'main');
  g.arc(12, 20, R, 180, 90, 0, 'main', g.swM, 'R=6', -8, -5);
  g.hLine(12, 20, 26, 'main');
  g.arc(20, 20, R, 0, 90, 1, 'main', g.swM);

  // Brand Blue single accent: upper R=6u semicircle vocal dome centered at (20, 12)
  // Equal 8u center-to-center spacing (4.4u open air) both left (6->14) and bottom (12->20)!
  g.arc(20, 12, R, 180, 360, 1, 'accent', g.swM, 'R=6', -8, 12);

  return g;
}

/* ═══════════════════════════════════════════════════════════════════════
   PURE-GEOMETRIC HANGUL '립랩' (32-tall master grid, ZERO font paths!)
   Proportions referenced from Pretendard (립 w:h ≈ 0.78:1, 랩 w:h ≈ 0.84:1).
   Shared quarter-circle radius R matches each concept's symbol!
   ═══════════════════════════════════════════════════════════════════════ */

function buildKoreanRipRap({
  swV = 3.8,
  rRieul = 2,
  rBieup = 4,
  bieupSmile = false,
  syllableGap = 7.0,
}) {
  const g = new GeoBuilder(swV, 0.93);
  const yTop = 2;
  const yMid = 8;
  const yBotUpper = 14;
  const yVowelBot = 15;
  const yBTop = 18.5;
  const yBMid = 23.5;
  const yBBot = 30;
  const overshoot = 0.7; // +2.5% optical overshoot

  const drawRieul = (xL, xR, showGuide = false) => {
    const r = rRieul;
    g.hLine(xL, xR - r, yTop);
    g.arc(xR - r, yTop + r, r, 270, 360, 1, 'main', null, showGuide ? `R=${r}` : '', 8, -12);
    if (yMid - r > yTop + r) g.vLine(xR, yTop + r, yMid - r);
    g.arc(xR - r, yMid - r, r, 0, 90, 1, 'main');
    g.hLine(xL + r, xR - r, yMid);
    g.arc(xL + r, yMid + r, r, 270, 180, 0, 'main');
    if (yBotUpper - r > yMid + r) g.vLine(xL, yMid + r, yBotUpper - r);
    g.arc(xL + r, yBotUpper - r, r, 180, 90, 0, 'main');
    g.hLine(xL + r, xR, yBotUpper);
  };

  const drawBieup = (xL, xR, showGuide = false) => {
    const r = rBieup;
    g.hLine(xL, xR, yBMid);

    if (bieupSmile) {
      // Exact C1 tangent smooth circular smile bottom (+2.5% overshoot at center, ZERO corner kink)
      const cx = (xL + xR) / 2;
      const halfW = (xR - xL) / 2;
      const yBottomPeak = yBBot + overshoot;
      const Rsmile = 18.0;
      const cySmile = yBottomPeak - Rsmile;
      const dxC = halfW - r;
      const dyC = Math.sqrt(Math.max(1, (Rsmile - r) * (Rsmile - r) - dxC * dxC));
      const cyFillet = cySmile + dyC;
      const thetaDeg = (Math.atan2(dyC, -dxC) * 180) / Math.PI;
      const thetaRightDeg = 180 - thetaDeg;

      g.vLine(xL, yBTop, cyFillet);
      g.vLine(xR, yBTop, cyFillet);
      g.arc(xL + r, cyFillet, r, 180, thetaDeg, 0, 'main', null, showGuide ? `R=${r}` : '', 4, -5);
      g.arc(cx, cySmile, Rsmile, thetaDeg, thetaRightDeg, 0, 'main', g.swH);
      g.arc(xR - r, cyFillet, r, 0, thetaRightDeg, 1, 'main');
    } else {
      const yB = yBBot + overshoot * 0.7; // +2.5% curved optical overshoot
      g.vLine(xL, yBTop, yB - r);
      g.vLine(xR, yBTop, yB - r);
      g.arc(xL + r, yB - r, r, 180, 90, 0, 'main', null, showGuide ? `R=${r}` : '', 4, -4);
      g.hLine(xL + r, xR - r, yB);
      g.arc(xR - r, yB - r, r, 0, 90, 1, 'main');
    }
  };

  // Syllable 1: '립' (x: 0..19)
  drawRieul(0, 13, true);
  g.vLine(19, yTop, yVowelBot);
  drawBieup(3, 19, true);

  // Syllable 2: '랩' (area-balanced gap, widened ㄹ 11.5u + ㅐ + aligned ㅂ)
  const x2 = 19 + syllableGap;
  drawRieul(x2, x2 + 11.5, false);
  g.vLine(x2 + 16.5, yTop, yVowelBot);
  g.vLine(x2 + 22.5, yTop, yVowelBot);
  g.hLine(x2 + 16.5, x2 + 22.5, yMid);
  drawBieup(x2 + 3, x2 + 22.5, false);

  return {
    geo: g,
    width: x2 + 22.5,
    height: 32,
    kerningBands: [{ x1: 19 + swV / 2, x2: x2 - swV / 2 }],
  };
}

/* ═══════════════════════════════════════════════════════════════════════
   PURE-GEOMETRIC ENGLISH 'LIPLAB' (32-tall master grid, ZERO font paths!)
   Every letter strictly built from semicircles, quarter-circles, rounded-cap lines.
   100% instantly legible ('A' classic apex +2.5% overshoot, flush corners, area kerning).
   ═══════════════════════════════════════════════════════════════════════ */

function buildEnglishLIPLAB({
  swV = 3.8,
  rL = 0,          // L heel quarter-circle radius (4, 0, or 6 matching symbol!)
  rP = 6.2,        // P semicircle radius
  tracking = 0,
}) {
  const g = new GeoBuilder(swV, 0.93);
  const yCap = 4;
  const yBase = 29;
  const overshoot = 0.65; // +2.6% optical overshoot on A apex
  const hFlush = (g.swV - g.swH) / 2;
  const yCapH = yCap + hFlush;
  const yBaseH = yBase - hFlush;

  const kerns = [];
  let cx = 0;

  // L (width = 13)
  const wL = 13;
  const drawL = (x, showGuide = false) => {
    if (rL > 0) {
      g.vLine(x, yCap, yBaseH - rL);
      g.arc(x + rL, yBaseH - rL, rL, 180, 90, 0, 'main', null, showGuide ? `R=${rL}` : '', 3, -4);
      g.hLine(x + rL, x + wL, yBaseH);
    } else {
      g.vLine(x, yCap, yBase);
      g.hLine(x, x + wL, yBaseH);
    }
  };

  drawL(cx, true);
  const endL1 = cx + wL;
  const gapLI = 3.8 + tracking;
  kerns.push({ x1: endL1 + swV / 2, x2: endL1 + gapLI - swV / 2 });
  cx = endL1 + gapLI;

  // I
  g.vLine(cx, yCap, yBase);
  const gapIP = 6.6 + tracking;
  kerns.push({ x1: cx + swV / 2, x2: cx + gapIP - swV / 2 });
  cx += gapIP;

  // P: stem + exact 180° semicircle bowl (R = rP)
  const pFlat = 5.5;
  g.vLine(cx, yCap, yBase);
  g.hLine(cx, cx + pFlat, yCapH);
  g.arc(cx + pFlat, yCapH + rP, rP, 270, 90, 1, 'main', null, `R=${rP}`, 3, 3);
  g.hLine(cx, cx + pFlat, yCapH + rP * 2);
  const endP = cx + pFlat + rP;
  const gapPL = 4.3 + tracking;
  kerns.push({ x1: endP + swV / 2, x2: endP + gapPL - swV / 2 });
  cx = endP + gapPL;

  // L2
  drawL(cx, false);
  const endL2 = cx + wL;
  const gapLA = 1.6 + tracking;
  kerns.push({ x1: endL2 + swV / 2, x2: endL2 + gapLA - swV / 2 });
  cx = endL2 + gapLA;

  // A: classic unmistakable geometric A with +2.6% apex overshoot
  const wA = 17;
  const aApexX = cx + wA / 2;
  const aApexY = yCap - overshoot;
  g.diagLine(cx, yBase, aApexX, aApexY);
  g.diagLine(aApexX, aApexY, cx + wA, yBase);
  const yCross = 21.5;
  const tCross = (yCross - aApexY) / (yBase - aApexY);
  const crossHalf = (wA / 2) * tCross;
  g.hLine(aApexX - crossHalf + 0.4, aApexX + crossHalf - 0.4, yCross);
  const endA = cx + wA;
  const gapAB = 4.3 + tracking;
  kerns.push({ x1: endA + swV / 2, x2: endA + gapAB - swV / 2 });
  cx = endA + gapAB;

  // B: stem + upper semicircle + slightly wider lower semicircle (optical stability)
  const bSpan = yBaseH - yCapH;
  const rB1 = +(bSpan * 0.235).toFixed(2);
  const rB2 = +((bSpan - rB1 * 2) / 2).toFixed(2);
  const yBMid = +(yCapH + rB1 * 2).toFixed(2);
  const bFlat1 = 5.5;
  const bFlat2 = 6.5;
  g.vLine(cx, yCap, yBase);
  g.hLine(cx, cx + bFlat1, yCapH);
  g.arc(cx + bFlat1, yCapH + rB1, rB1, 270, 90, 1, 'main', null, `R=${rB1}`, 3, 3);
  g.hLine(cx, cx + bFlat1, yBMid);
  g.hLine(cx, cx + bFlat2, yBMid);
  g.arc(cx + bFlat2, yBMid + rB2, rB2, 270, 90, 1, 'main', null, `R=${rB2}`, 3, 3);
  g.hLine(cx, cx + bFlat2, yBaseH);

  return {
    geo: g,
    width: cx + bFlat2 + rB2,
    height: 32,
    kerningBands: kerns,
  };
}

/* ═══════════════════════════════════════════════════════════════════════
   SVG WRAPPERS & ARCHITECTURAL CONSTRUCTION BLUEPRINT (construction.svg)
   ═══════════════════════════════════════════════════════════════════════ */

function wrapSvg(viewBox, inner, width = null, height = null) {
  const sizeAttrs = width && height ? ` width="${width}" height="${height}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${sizeAttrs} fill="none">\n  ${inner.trim()}\n</svg>\n`;
}

function buildSymbolSvg(symGeo, colorMap) {
  const scale = 2.875;
  const off = 4;
  return wrapSvg(
    '0 0 100 100',
    `<g transform="translate(${off}, ${off}) scale(${scale})">\n    ${symGeo.render(colorMap)}\n  </g>`
  );
}

function buildWordmarkSvg(wmObj, colorMap, pad = 4) {
  const vbW = fmt(wmObj.width + pad * 2);
  const vbH = fmt(wmObj.height + pad * 2);
  return wrapSvg(
    `0 0 ${vbW} ${vbH}`,
    `<g transform="translate(${pad}, ${pad})">\n    ${wmObj.geo.render(colorMap)}\n  </g>`
  );
}

function buildLockupSvg({ symGeo, wmObj, colorMap, gap = 8.5, padX = 5, padY = 4 }) {
  const symW = 32;
  const totalH = Math.max(32, wmObj.height) + padY * 2;
  const totalW = padX * 2 + symW + gap + wmObj.width;
  const inner = `<g transform="translate(${fmt(padX)}, ${fmt(padY)})">
    ${symGeo.render(colorMap)}
  </g>
  <g transform="translate(${fmt(padX + symW + gap)}, ${fmt(padY)})">
    ${wmObj.geo.render(colorMap)}
  </g>`;
  return wrapSvg(`0 0 ${fmt(totalW)} ${fmt(totalH)}`, inner);
}

function buildAppIconSvg({ bgColor, symGeo, colorMap, border = null, scale = 23.0 }) {
  const off = (1024 - 32 * scale) / 2;
  const borderRect = border
    ? `\n  <rect x="6" y="6" width="1012" height="1012" rx="222" stroke="${border}" stroke-width="12" fill="none"/>`
    : '';
  const inner = `<rect width="1024" height="1024" rx="228" fill="${bgColor}"/>${borderRect}
  <g transform="translate(${fmt(off)}, ${fmt(off)}) scale(${fmt(scale)})">
    ${symGeo.render(colorMap)}
  </g>`;
  return wrapSvg('0 0 1024 1024', inner, 1024, 1024);
}

function buildConstructionSvg(c) {
  const U = 8;
  const padL = 24;
  const padT = 38;
  const padR = 24;
  const padB = 34;

  const symX = 0;
  const koX = 42;
  const enX = koX + Math.ceil(c.ko.width) + 12;
  const totalU = Math.ceil(enX + c.en.width) + 2;
  const rowsU = 34;

  const W = padL + totalU * U + padR;
  const H = padT + rowsU * U + padB;

  const parts = [];
  parts.push(`<rect width="${W}" height="${H}" rx="12" fill="#FAFCFF" stroke="#DCE4F0" stroke-width="1"/>`);
  parts.push(`<text x="${padL}" y="23" font-family="Pretendard Variable, Pretendard, sans-serif" font-size="11.5" font-weight="700" fill="#101828">${c.code} ${c.title} · 순수 기하 작도판 (글꼴 path 0%)</text>`);
  parts.push(`<text x="${W - padR}" y="23" text-anchor="end" font-family="ui-monospace, Consolas, monospace" font-size="10.5" fill="#4A5565">Grid 1u · V=${c.swV}u / H=${(c.swV * 0.93).toFixed(2)}u (-7%) · Overshoot +2.5% · ${c.grammarNote}</text>`);

  const gx0 = padL;
  const gy0 = padT;
  const gridLines = [];
  for (let x = 0; x <= totalU; x++) {
    const px = gx0 + x * U;
    const major = x % 4 === 0;
    gridLines.push(`<line x1="${px}" y1="${gy0}" x2="${px}" y2="${gy0 + rowsU * U}" stroke="${major ? '#D4DFEE' : '#EDF2F9'}" stroke-width="${major ? 0.9 : 0.5}"/>`);
  }
  for (let y = 0; y <= rowsU; y++) {
    const py = gy0 + y * U;
    const major = y % 4 === 0;
    gridLines.push(`<line x1="${gx0}" y1="${py}" x2="${gx0 + totalU * U}" y2="${py}" stroke="${major ? '#D4DFEE' : '#EDF2F9'}" stroke-width="${major ? 0.9 : 0.5}"/>`);
  }
  parts.push(`<g>${gridLines.join('')}</g>`);

  const guideY = (u, color, dash, label) => {
    const py = gy0 + u * U;
    return `<line x1="${gx0 - 6}" y1="${fmt(py)}" x2="${gx0 + totalU * U + 6}" y2="${fmt(py)}" stroke="${color}" stroke-width="0.9" stroke-dasharray="${dash}"/>
    <text x="${gx0 + totalU * U + 2}" y="${fmt(py - 3)}" text-anchor="end" font-family="ui-monospace, Consolas, monospace" font-size="8.5" fill="${color}">${label}</text>`;
  };
  parts.push(guideY(2, '#64748B', '3 3', 'y=2 cap'));
  parts.push(guideY(30, '#64748B', '3 3', 'y=30 base'));
  parts.push(guideY(30.7, '#0EA5E9', '2 2', '+2.5% overshoot'));

  const drawBands = (bands, offsetX, y1, y2) =>
    bands
      .map((b) => {
        const x1 = gx0 + (offsetX + b.x1) * U;
        const w = Math.max(2, (b.x2 - b.x1) * U);
        return `<rect x="${fmt(x1)}" y="${fmt(gy0 + y1 * U)}" width="${fmt(w)}" height="${fmt((y2 - y1) * U)}" fill="#155DFC" fill-opacity="0.06"/>`;
      })
      .join('');
  parts.push(drawBands(c.ko.kerningBands, koX, 1, 31));
  parts.push(drawBands(c.en.kerningBands, enX, 3, 30));

  const renderSection = (geo, offsetX, colorMap) => {
    const tx = gx0 + offsetX * U;
    const ty = gy0;
    const shapeLayer = `<g transform="translate(${fmt(tx)}, ${fmt(ty)}) scale(${U})" opacity="0.22">${geo.render(colorMap)}</g>`;
    const skel = geo.elems
      .map((el) => `<path d="${el.d}" stroke="#101828" stroke-width="${fmt(1.2 / U)}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`)
      .join('');
    const skelLayer = `<g transform="translate(${fmt(tx)}, ${fmt(ty)}) scale(${U})">${skel}</g>`;

    const guides = geo.circles
      .map((ci) => {
        const px = tx + ci.cx * U;
        const py = ty + ci.cy * U;
        const pr = ci.r * U;
        const lbl = ci.label
          ? `<text x="${fmt(px + (ci.labelDx ?? 4))}" y="${fmt(py + (ci.labelDy ?? -4))}" font-family="ui-monospace, Consolas, monospace" font-size="8.5" font-weight="600" fill="#155DFC">${ci.label}</text>`
          : '';
        return `<circle cx="${fmt(px)}" cy="${fmt(py)}" r="${fmt(pr)}" stroke="#155DFC" stroke-opacity="0.5" stroke-width="0.9" stroke-dasharray="3 2.5" fill="none"/>
        <circle cx="${fmt(px)}" cy="${fmt(py)}" r="2.2" fill="#155DFC"/>${lbl}`;
      })
      .join('');

    const pts = geo.points
      .map((pt) => `<circle cx="${fmt(tx + pt.x * U)}" cy="${fmt(ty + pt.y * U)}" r="1.6" fill="#FFFFFF" stroke="#0EA5E9" stroke-width="1"/>`)
      .join('');

    return shapeLayer + skelLayer + `<g>${guides}${pts}</g>`;
  };

  parts.push(renderSection(c.symGeo, symX, c.colors));
  parts.push(renderSection(c.ko.geo, koX, c.colors));
  parts.push(renderSection(c.en.geo, enX, c.colors));

  const footY = H - 12;
  parts.push(`<text x="${gx0 + 16 * U}" y="${footY}" text-anchor="middle" font-family="Pretendard Variable, sans-serif" font-size="10" font-weight="600" fill="#4A5565">심볼 (32×32 격자)</text>`);
  parts.push(`<text x="${gx0 + (koX + c.ko.width / 2) * U}" y="${footY}" text-anchor="middle" font-family="Pretendard Variable, sans-serif" font-size="10" font-weight="600" fill="#4A5565">한글 '립랩' (${c.koNote})</text>`);
  parts.push(`<text x="${gx0 + (enX + c.en.width / 2) * U}" y="${footY}" text-anchor="middle" font-family="Pretendard Variable, sans-serif" font-size="10" font-weight="600" fill="#4A5565">영문 'LIPLAB' (${c.enNote})</text>`);

  return wrapSvg(`0 0 ${W} ${H}`, parts.join('\n  '), W, H);
}

/* ═══════════════════════════════════════════════════════════════════════
   ASSEMBLE 3 V2 CONCEPTS
   ═══════════════════════════════════════════════════════════════════════ */

const CONCEPTS = [
  {
    id: '1',
    code: '01',
    title: '입술 모노그램 L·B',
    swV: 3.8,
    grammarNote: '공유 반지름 R=4.5u (심볼·ㅂ·L)',
    koNote: 'ㅂ R=4.5u + C1 접선 웃는 원호',
    enNote: 'L R=4.5u · P/B 반원 · A 정점 +2.6%',
    symGeo: buildSymbol1Geo(3.8),
    ko: buildKoreanRipRap({ swV: 3.8, rRieul: 2.0, rBieup: 4.5, bieupSmile: true, syllableGap: 7.0 }),
    en: buildEnglishLIPLAB({ swV: 3.8, rL: 4.5, rP: 6.2, tracking: 0 }),
    colors: { symbol: BRAND_BLUE, main: INK, accent: BRAND_BLUE },
    revColors: { symbol: WHITE, main: WHITE, accent: WHITE },
    monoColors: { symbol: INK, main: INK, accent: INK },
    appIconBg: BRAND_BLUE,
    appIconColors: { symbol: WHITE, main: WHITE, accent: WHITE },
    appIconBorder: null,
  },
  {
    id: '2',
    code: '02',
    title: '열린 입술 ㅂ',
    swV: 4.0,
    grammarNote: '공유 반지름 R=5u (ㅂ 그릇·립랩) + 90° 입술 아치 R=10√2',
    koNote: 'ㅂ 하단 R=5u 4분원',
    enNote: '단색 #155DFC · 직교 L + 반원 P/B',
    symGeo: buildSymbol2Geo(4.0),
    ko: buildKoreanRipRap({ swV: 4.0, rRieul: 2.0, rBieup: 5, bieupSmile: false, syllableGap: 7.2 }),
    en: buildEnglishLIPLAB({ swV: 4.0, rL: 0, rP: 6.2, tracking: 0.3 }),
    colors: { symbol: BRAND_BLUE, main: BRAND_BLUE, accent: BRAND_BLUE },
    revColors: { symbol: WHITE, main: WHITE, accent: WHITE },
    monoColors: { symbol: INK, main: INK, accent: INK },
    appIconBg: BRAND_BLUE,
    appIconColors: { symbol: WHITE, main: WHITE, accent: WHITE },
    appIconBorder: null,
  },
  {
    id: '3',
    code: '03',
    title: '입술 그릇 · 소리 돔',
    swV: 3.6,
    grammarNote: '공유 반지름 R=6u (소리 돔·입술 그릇·ㅂ·L·P/B)',
    koNote: 'ㅂ 하단 R=6u 4분원',
    enNote: 'L R=6u · P R=6u · 먹색 단색',
    symGeo: buildSymbol3Geo(3.6),
    ko: buildKoreanRipRap({ swV: 3.6, rRieul: 1.5, rBieup: 6, bieupSmile: false, syllableGap: 6.8 }),
    en: buildEnglishLIPLAB({ swV: 3.6, rL: 6, rP: 6.0, tracking: -0.2 }),
    colors: { symbol: INK, main: INK, accent: BRAND_BLUE },
    revColors: { symbol: WHITE, main: WHITE, accent: WHITE },
    monoColors: { symbol: INK, main: INK, accent: INK },
    appIconBg: WHITE,
    appIconColors: { symbol: INK, main: INK, accent: BRAND_BLUE },
    appIconBorder: '#CBD5E1',
  },
];

fs.mkdirSync(REV_DIR, { recursive: true });

for (const c of CONCEPTS) {
  const dir = path.join(OUT_ROOT, c.id);
  fs.mkdirSync(dir, { recursive: true });

  fs.writeFileSync(path.join(dir, 'symbol.svg'), buildSymbolSvg(c.symGeo, c.colors));
  fs.writeFileSync(path.join(dir, 'wordmark-ko.svg'), buildWordmarkSvg(c.ko, c.colors, 4));
  fs.writeFileSync(path.join(dir, 'wordmark-en.svg'), buildWordmarkSvg(c.en, c.colors, 4));
  fs.writeFileSync(path.join(dir, 'lockup-ko.svg'), buildLockupSvg({ symGeo: c.symGeo, wmObj: c.ko, colorMap: c.colors, gap: 8.5 }));
  fs.writeFileSync(path.join(dir, 'lockup-en.svg'), buildLockupSvg({ symGeo: c.symGeo, wmObj: c.en, colorMap: c.colors, gap: 9.0 }));
  fs.writeFileSync(path.join(dir, 'app-icon.svg'), buildAppIconSvg({
    bgColor: c.appIconBg,
    symGeo: c.symGeo,
    colorMap: c.appIconColors,
    border: c.appIconBorder,
    scale: 23.0,
  }));
  fs.writeFileSync(path.join(dir, 'mono.svg'), buildLockupSvg({ symGeo: c.symGeo, wmObj: c.ko, colorMap: c.monoColors, gap: 8.5 }));
  fs.writeFileSync(path.join(dir, 'construction.svg'), buildConstructionSvg(c));

  fs.writeFileSync(path.join(REV_DIR, `lockup-ko-rev-${c.id}.svg`), buildLockupSvg({ symGeo: c.symGeo, wmObj: c.ko, colorMap: c.revColors, gap: 8.5 }));
  fs.writeFileSync(path.join(REV_DIR, `lockup-en-rev-${c.id}.svg`), buildLockupSvg({ symGeo: c.symGeo, wmObj: c.en, colorMap: c.revColors, gap: 9.0 }));
  fs.writeFileSync(path.join(REV_DIR, `symbol-rev-${c.id}.svg`), buildSymbolSvg(c.symGeo, c.revColors));

  console.log(`Built v2 pure-geometric concept ${c.id} (${c.title})`);
}
