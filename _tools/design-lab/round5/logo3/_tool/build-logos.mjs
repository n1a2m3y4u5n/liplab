import fs from 'node:fs';
import path from 'node:path';

const OUT_ROOT = 'D:/work/liplab-next/_tools/design-lab/round5/logo3';
const REV_DIR = path.join(OUT_ROOT, '_tool', 'rev');

const BRAND_BLUE = '#155DFC';
const INK = '#101828';
const WHITE = '#FFFFFF';

const fmt = (n) => Number(n.toFixed(2));
const rad = (deg) => (deg * Math.PI) / 180;

/**
 * Pure circular arc helper (SVG +x right, +y down; 0°=right, 90°=down, 180°=left, 270°=up).
 * sweep=1 means increasing angle (clockwise in SVG).
 */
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
    aCmd: `A ${fmt(r)} ${fmt(r)} 0 ${largeArc} ${sweep} ${fmt(e.x)} ${fmt(e.y)}`,
  };
}

/**
 * Geometry Collector — every stroke (vertical, horizontal, arc, diagonal, circle)
 * is recorded along with its exact construction circles/points so final SVG & construction.svg
 * come from ONE single mathematical source of truth.
 */
class GeoBuilder {
  constructor(swV, hRatio = 0.93) {
    this.swV = swV;
    this.swH = +(swV * hRatio).toFixed(2); // 5~8% thinner horizontal strokes (Rule ③)
    this.swM = +(swV * ((1 + hRatio) / 2)).toFixed(2); // smooth optical midpoint for arcs/diagonals
    this.elems = []; // { type: 'path'|'circle', d?, cx?, cy?, r?, sw, colorRole: 'main'|'accent'|'symbol', fill? }
    this.circles = []; // construction circles { cx, cy, r, label? }
    this.centers = []; // grid intersections / centers { x, y }
    this.points = []; // endpoints { x, y }
  }

  addCircleGuide(cx, cy, r, label = '', labelDx = 4, labelDy = -4) {
    this.circles.push({ cx, cy, r, label, labelDx, labelDy });
    this.centers.push({ x: cx, y: cy });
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
      sw: this.swV * 0.97,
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

  circleStroke(cx, cy, r, colorRole = 'main', swOverride = null, label = '', labelDx = 4, labelDy = -4) {
    this.elems.push({
      type: 'circle',
      cx,
      cy,
      r,
      sw: swOverride ?? this.swM,
      colorRole,
      fill: false,
    });
    this.addCircleGuide(cx, cy, r, label, labelDx, labelDy);
  }

  circleDot(cx, cy, r, colorRole = 'accent', label = '', labelDx = 4, labelDy = -4) {
    this.elems.push({
      type: 'circle',
      cx,
      cy,
      r,
      sw: 0,
      colorRole,
      fill: true,
    });
    this.addCircleGuide(cx, cy, r, label, labelDx, labelDy);
  }

  rawPath(d, sw, colorRole = 'main') {
    this.elems.push({ type: 'path', d, sw, colorRole });
  }

  render(colorMap) {
    return this.elems
      .map((el) => {
        const col = colorMap[el.colorRole] ?? colorMap.main;
        if (el.type === 'circle') {
          if (el.fill) {
            return `<circle cx="${fmt(el.cx)}" cy="${fmt(el.cy)}" r="${fmt(el.r)}" fill="${col}"/>`;
          }
          return `<circle cx="${fmt(el.cx)}" cy="${fmt(el.cy)}" r="${fmt(el.r)}" stroke="${col}" stroke-width="${fmt(el.sw)}" fill="none"/>`;
        }
        return `<path d="${el.d}" stroke="${col}" stroke-width="${fmt(el.sw)}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
      })
      .join('\n    ');
  }
}

/* ═══════════════════════════════════════════════════════════════════════
   3 PURE-GEOMETRIC SYMBOLS (32×32 grid, exact grid centers & circles/arcs)
   Every symbol uses ONLY: circles, semicircles, quarter-circle arcs, rounded lines.
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * Symbol 1 — 「열린 입술 · 소리 호 (Open Lip & Voice Wave)」
 * 32×32 grid · sw = 3.8u · Pure 90° quarter-circles & 180° semicircle on exact grid centers:
 * Upper lip arch (90° Q-arc, center (12,17), R=8√2) + lower warm smile bowl (180° semicircle,
 * center (12,17), R=8u) + radiating voice wave arc (90° Q-arc, center (21,16), R=6√2).
 * Zero boxiness, zero eye corners, zero cartoon lips — pure geometric voice-from-lips!
 */
function buildSymbol1Geo(sw = 3.8) {
  const g = new GeoBuilder(sw, 0.93);
  // Upper Lip Arch: EXACT 90° quarter-circle, center (12, 17), R = 8√2 ≈ 11.31
  // Endpoints: (4, 9) -> peak (12, 5.69) -> (20, 9)
  const Rupper = Math.hypot(8, 8);
  g.arc(12, 17, Rupper, 225, 315, 1, 'symbol', g.swM, 'R=8√2', -28, -6);

  // Lower Lip Smile: EXACT 180° semicircle, center (12, 17), R = 8u (exact concentric center with upper lip!)
  // Endpoints: (4, 17) -> trough (12, 25) -> (20, 17)
  g.arc(12, 17, 8, 0, 180, 1, 'symbol', g.swM, 'R=8', 4, 10);

  // Outgoing Voice Wave: EXACT 90° quarter-circle, center (21, 16), R = 6√2 ≈ 8.49
  // Endpoints: (27, 10) -> crest (29.49, 16) -> (27, 22) — generous open air from lip ends!
  const Rwave = Math.hypot(6, 6);
  g.arc(21, 16, Rwave, 315, 45, 1, 'symbol', g.swM, 'R=6√2', -10, -8);

  return g;
}

/**
 * Symbol 2 — 「원호 말풍선 · 열린 입 (Circular Speech-Smile)」
 * 32×32 grid · sw = 4.2u · Bold wider speech bubble (R=11u outer quarter-circles + bottom-left speech corner)
 * with generous R=5.5u inner speaking-smile semicircle (shared grammar with ㅂ R=5u lower arcs!).
 */
function buildSymbol2Geo(sw = 4.2) {
  const g = new GeoBuilder(sw, 0.93);
  const Ro = 11;
  const Ri = 5.5;
  // Outer speech bubble: centers (14, 15) and (18, 15), R=11 -> x: 3..29, y: 4..26 (wider horizontal speech proportion!)
  g.arc(14, 15, Ro, 180, 270, 1, 'symbol', g.swM, 'R=11', -24, -6);
  g.hLine(14, 18, 4, 'symbol');
  g.arc(18, 15, Ro, 270, 360, 1, 'symbol', g.swM);
  g.arc(18, 15, Ro, 0, 90, 1, 'symbol', g.swM);
  // Bottom-left speech-bubble corner: (3, 15) -> (3, 26) -> (18, 26)
  g.vLine(3, 15, 26, 'symbol');
  g.hLine(3, 18, 26, 'symbol');

  // Inner speaking-lip smile: EXACT 180° semicircle (R = 5.5u, center (16, 14) -> (10.5, 14) under (16, 19.5) to (21.5, 14))
  g.arc(16, 14, Ri, 0, 180, 1, 'symbol', g.swM, 'R=5.5', 4, -5);

  return g;
}

/**
 * Symbol 3 — 「파형 입술 · 정밀 원호 (Harmonic Wave-Lips)」
 * 32×32 grid · sw = 3.6u · Deep Ink (#101828) upper & lower pure 90° quarter-circle lip arcs
 * framing ONE vivid Brand Blue (#155DFC) harmonic wave built from TWO tangent 90° quarter-circles!
 * Every single arc center and endpoint sits on an EXACT integer grid intersection!
 */
function buildSymbol3Geo(sw = 3.6) {
  const g = new GeoBuilder(sw, 0.93);
  // Upper Ink Lip Arc: EXACT 90° quarter-circle, center (16, 16), R = 8*sqrt(2) ≈ 11.31
  // Endpoints: (8, 8) -> (24, 8), peak at (16, 4.69) — exact grid center & endpoints!
  const Rlip = Math.hypot(8, 8);
  g.arc(16, 16, Rlip, 225, 315, 1, 'main', g.swM, 'R=8√2');

  // Lower Ink Lip Arc: EXACT 90° quarter-circle, center (16, 16), R = 8*sqrt(2)
  // Endpoints: (8, 24) -> (24, 24), trough at (16, 27.31)
  g.arc(16, 16, Rlip, 45, 135, 1, 'main', g.swM);

  // Center Brand Blue Harmonic Wave: TWO tangent EXACT 90° quarter-circles!
  // Left crest: center (9, 23), R = 7*sqrt(2) ≈ 9.90, endpoints (2, 16) -> (16, 16), crest y = 13.10
  // Right trough: center (23, 9), R = 7*sqrt(2) ≈ 9.90, endpoints (16, 16) -> (30, 16), trough y = 18.90
  // Exact C1 tangent continuity at (16, 16)!
  const Rwave = Math.hypot(7, 7);
  g.arc(9, 23, Rwave, 225, 315, 1, 'accent', g.swM, 'R=7√2');
  g.arc(23, 9, Rwave, 135, 45, 0, 'accent', g.swM);

  return g;
}

/* ═══════════════════════════════════════════════════════════════════════
   PURE-GEOMETRIC HANGUL '립랩' (32-tall master grid)
   Proportions referenced from Pretendard (w:h ≈ 0.80:1 for 립, 0.84:1 for 랩,
   ㅂ indented +3u from left, aligned flush-right with ㅣ/ㅐ).
   Rule ①: ONLY circles, semicircles, quarter-circle arcs, rounded-cap lines.
   Rule ②: Single unified stroke weight swV on exact integer grid intersections.
   Rule ③: Horizontal strokes -7% thinner (swH), curved bottoms overshoot +2.5% (+0.7u).
   Rule ④: Shared corner/arc radii with each concept's symbol grammar.
   ═══════════════════════════════════════════════════════════════════════ */

function buildKoreanRipRap({
  swV = 3.6,
  rRieul = 2,       // quarter-circle turn radius for ㄹ (exact integer!)
  rBieup = 4,       // quarter-circle lower corner radius for ㅂ (shared arc grammar!)
  bieupSmile = false, // Concept 1: gentle circular-arc smile on ㅂ bottom (+2.5% overshoot)
  syllableGap = 6.5, // optical area-balanced gap between 립 and 랩
}) {
  const g = new GeoBuilder(swV, 0.93);

  // Vertical layout on 32-tall grid (y: 2..30, total outer height ≈ 31.6u):
  // Upper zone (ㄹ + ㅣ/ㅐ): y = 2, 8, 14 (6u vertical pitch -> generous air inside ㄹ!)
  // Vowel stems ㅣ, ㅐ: y = 2..15
  // Lower zone (ㅂ 받침): top tips y = 19, middle bar y = 24, bottom baseline y = 30
  const yTop = 2;
  const yMid = 8;
  const yBotUpper = 14;
  const yVowelBot = 15;
  const yBTop = 18.5;
  const yBMid = 23.5;
  const yBBot = 30;
  const overshoot = 0.7; // +2.5% of 28u body height

  // Helper: Draw geometric ㄹ inside [xL, xR] × [yTop..yBotUpper]
  // Uses exact quarter-circle arcs of radius rRieul on grid intersections, with a short
  // clean vertical segment so ㄹ is 100% unmistakably Korean ㄹ (never '2' or 'S').
  const drawRieul = (xL, xR, showGuide = false) => {
    const r = rRieul;
    // Top bar: (xL, yTop) -> (xR - r, yTop)
    g.hLine(xL, xR - r, yTop);
    // Top-right Q-arc: center (xR - r, yTop + r), 270° -> 360°
    g.arc(xR - r, yTop + r, r, 270, 360, 1, 'main', null, showGuide ? `R=${r}` : '', 10, -14);
    // Right short vertical: (xR, yTop + r) -> (xR, yMid - r)
    if (yMid - r > yTop + r) g.vLine(xR, yTop + r, yMid - r);
    // Mid-right Q-arc: center (xR - r, yMid - r), 0° -> 90°
    g.arc(xR - r, yMid - r, r, 0, 90, 1, 'main');
    // Middle bar: (xR - r, yMid) -> (xL + r, yMid)
    g.hLine(xL + r, xR - r, yMid);
    // Mid-left Q-arc: center (xL + r, yMid + r), 270° -> 180° (CCW sweep=0)
    g.arc(xL + r, yMid + r, r, 270, 180, 0, 'main');
    // Left short vertical: (xL, yMid + r) -> (xL, yBotUpper - r)
    if (yBotUpper - r > yMid + r) g.vLine(xL, yMid + r, yBotUpper - r);
    // Bottom-left Q-arc: center (xL + r, yBotUpper - r), 180° -> 90° (CCW sweep=0)
    g.arc(xL + r, yBotUpper - r, r, 180, 90, 0, 'main');
    // Bottom bar: (xL + r, yBotUpper) -> (xR, yBotUpper)
    g.hLine(xL + r, xR, yBotUpper);
  };

  // Helper: Draw geometric ㅂ inside [xL, xR] × [yBTop..yBBot]
  // Shares quarter-circle radius rBieup (or gentle circular smile arc with +2.5% overshoot!)
  const drawBieup = (xL, xR, showGuide = false) => {
    const r = rBieup;
    // Left & right vertical legs down to curve tangent
    g.vLine(xL, yBTop, yBBot - r);
    g.vLine(xR, yBTop, yBBot - r);
    // Middle horizontal crossbar
    g.hLine(xL, xR, yBMid);

    if (bieupSmile) {
      // Exact C1 tangent smooth circular smile bottom (+2.5% overshoot at center, ZERO corner kink!):
      // Two small corner fillets (r) tangent to vertical legs AND tangent to a smooth lower circular arc (Rsmile).
      const cx = (xL + xR) / 2;
      const halfW = (xR - xL) / 2;
      const yBottomPeak = yBBot + overshoot; // 30.7 (+2.5% overshoot!)
      const Rsmile = 18.0; // graceful warm circular smile radius
      const cySmile = yBottomPeak - Rsmile;
      // Fillet circle center sits at x = xL + r (tangent to vertical x=xL) and distance (Rsmile - r) from (cx, cySmile)
      const dxC = halfW - r;
      const dyC = Math.sqrt(Math.max(1, (Rsmile - r) * (Rsmile - r) - dxC * dxC));
      const cyFillet = cySmile + dyC;
      // Tangent angle from (cx, cySmile) to left fillet center (xL + r, cyFillet):
      const thetaRad = Math.atan2(dyC, -dxC); // in (90°, 180°)
      const thetaDeg = (thetaRad * 180) / Math.PI;
      const thetaRightDeg = 180 - thetaDeg; // symmetric in (0°, 90°)

      // Redraw vertical legs exact to cyFillet!
      g.elems.splice(-3, 2); // replace the 2 vertical legs just pushed with exact cyFillet height
      g.vLine(xL, yBTop, cyFillet);
      g.vLine(xR, yBTop, cyFillet);

      // Left fillet: 180° -> thetaDeg (CCW sweep=0)
      g.arc(xL + r, cyFillet, r, 180, thetaDeg, 0, 'main', null, showGuide ? `R=${r}` : '', 4, -5);
      // Center smile arc: thetaDeg -> thetaRightDeg (CCW sweep=0, passes through 90° bottom!)
      g.arc(cx, cySmile, Rsmile, thetaDeg, thetaRightDeg, 0, 'main', g.swH);
      // Right fillet: 0° -> thetaRightDeg (CW sweep=1)
      g.arc(xR - r, cyFillet, r, 0, thetaRightDeg, 1, 'main');
    } else {
      // Clean quarter-circle cradled lower corners + subtle optical overshoot on curved lower vessel
      const yB = r >= 4 ? yBBot + overshoot * 0.7 : yBBot;
      g.elems.splice(-3, 2);
      g.vLine(xL, yBTop, yB - r);
      g.vLine(xR, yBTop, yB - r);
      g.arc(xL + r, yB - r, r, 180, 90, 0, 'main', null, showGuide ? `R=${r}` : '', 4, -4);
      g.hLine(xL + r, xR - r, yB);
      g.arc(xR - r, yB - r, r, 0, 90, 1, 'main');
    }
  };

  // ── Syllable 1: '립' (x: 0..20, exact Pretendard 0.78:1 width-to-height ratio!) ──
  drawRieul(0, 13, true);
  g.vLine(19, yTop, yVowelBot);
  drawBieup(3, 19, true);

  // ── Syllable 2: '랩' (optically balanced ㄹ width 11.5u + crisp ㅐ + aligned ㅂ) ──
  const x2 = 19 + syllableGap;
  drawRieul(x2, x2 + 11.5, false);
  g.vLine(x2 + 16.5, yTop, yVowelBot);
  g.vLine(x2 + 22.5, yTop, yVowelBot);
  g.hLine(x2 + 16.5, x2 + 22.5, yMid);
  drawBieup(x2 + 3, x2 + 22.5, false);

  const totalW = x2 + 22.5;
  return {
    geo: g,
    width: totalW,
    height: 32,
    kerningBands: [{ x1: 19 + swV / 2, x2: x2 - swV / 2 }],
  };
}

/* ═══════════════════════════════════════════════════════════════════════
   PURE-GEOMETRIC LATIN 'LIPLAB' & 'liplab' (32-tall master grid)
   Every letter built ONLY from circles, semicircles, quarter-circle arcs, rounded lines.
   100% instantly legible (classic real 'A' with +2.5% apex overshoot, never H/R/Λ!).
   Area-based optical kerning across every letter pair.
   ═══════════════════════════════════════════════════════════════════════ */

function buildEnglishUppercase({
  swV = 3.6,
  rCorner = 2,   // subtle quarter-circle foot on L (0 = crisp rounded-join, 2 = soft arc)
  tracking = 0,
}) {
  const g = new GeoBuilder(swV, 0.93);
  const yCap = 4;
  const yBase = 29; // cap height = 25u (optically matches 30u Korean Hangul!)
  const overshoot = 0.65; // +2.6% optical overshoot on curved bowls & pointed apex 'A'

  // Flush alignment offset so outer edge of horizontal stroke aligns 100% flush with vertical cap!
  const hFlush = (g.swV - g.swH) / 2;
  const yCapH = yCap + hFlush;
  const yBaseH = yBase - hFlush;

  const kerns = [];
  let cx = 0;

  // L (width = 13)
  const wL = 13;
  if (rCorner > 0) {
    g.vLine(cx, yCap, yBaseH - rCorner);
    g.arc(cx + rCorner, yBaseH - rCorner, rCorner, 180, 90, 0, 'main', null, `R=${rCorner}`);
    g.hLine(cx + rCorner, cx + wL, yBaseH);
  } else {
    g.vLine(cx, yCap, yBase);
    g.hLine(cx, cx + wL, yBaseH);
  }
  const endL1 = cx + wL;
  const gapLI = 3.8 + tracking;
  kerns.push({ x1: endL1 + swV / 2, x2: endL1 + gapLI - swV / 2 });
  cx = endL1 + gapLI;

  // I
  g.vLine(cx, yCap, yBase);
  const gapIP = 6.6 + tracking;
  kerns.push({ x1: cx + swV / 2, x2: cx + gapIP - swV / 2 });
  cx = cx + gapIP;

  // P: vertical stem + exact 180° semicircle bowl (R = 6.5u)
  const rP = 6.5;
  const pFlat = 5.5;
  g.vLine(cx, yCap, yBase);
  g.hLine(cx, cx + pFlat, yCapH);
  g.arc(cx + pFlat, yCapH + rP, rP, 270, 90, 1, 'main', null, `R=${rP}`);
  g.hLine(cx, cx + pFlat, yCapH + rP * 2);
  const endP = cx + pFlat + rP;
  // Tightened P -> L for equal visual whitespace area!
  const gapPL = 4.3 + tracking;
  kerns.push({ x1: endP + swV / 2, x2: endP + gapPL - swV / 2 });
  cx = endP + gapPL;

  // L2
  if (rCorner > 0) {
    g.vLine(cx, yCap, yBaseH - rCorner);
    g.arc(cx + rCorner, yBaseH - rCorner, rCorner, 180, 90, 0, 'main');
    g.hLine(cx + rCorner, cx + wL, yBaseH);
  } else {
    g.vLine(cx, yCap, yBase);
    g.hLine(cx, cx + wL, yBaseH);
  }
  const endL2 = cx + wL;
  const gapLA = 1.6 + tracking;
  kerns.push({ x1: endL2 + swV / 2, x2: endL2 + gapLA - swV / 2 });
  cx = endL2 + gapLA;

  // A (100% classic unmistakable uppercase A, apex overshoots +2.6% above yCap!)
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
  // Tightened A -> B for equal visual whitespace area!
  const gapAB = 4.3 + tracking;
  kerns.push({ x1: endA + swV / 2, x2: endA + gapAB - swV / 2 });
  cx = endA + gapAB;

  // B: vertical stem + upper semicircle (R = 5.8u) + lower semicircle (R = 6.55u) flush-aligned!
  const bSpan = yBaseH - yCapH;
  const rB1 = +(bSpan * 0.235).toFixed(2);
  const rB2 = +((bSpan - rB1 * 2) / 2).toFixed(2);
  const yBMid = +(yCapH + rB1 * 2).toFixed(2);
  const bFlat1 = 5.5;
  const bFlat2 = 6.5;
  g.vLine(cx, yCap, yBase);
  g.hLine(cx, cx + bFlat1, yCapH);
  g.arc(cx + bFlat1, yCapH + rB1, rB1, 270, 90, 1, 'main', null, `R=${rB1}`);
  g.hLine(cx, cx + bFlat1, yBMid);
  g.hLine(cx, cx + bFlat2, yBMid);
  g.arc(cx + bFlat2, yBMid + rB2, rB2, 270, 90, 1, 'main', null, `R=${rB2}`);
  g.hLine(cx, cx + bFlat2, yBaseH);

  const totalW = cx + bFlat2 + rB2;
  return {
    geo: g,
    width: totalW,
    height: 32,
    yCap,
    yBase,
    overshoot,
    kerningBands: kerns,
  };
}

/**
 * Pure Bauhaus Geometric Lowercase 'liplab' (for Concept 3)
 * p, a, b bowls are EXACT grid circles (R = 7.35u -> +2.5% overshoot top & bottom!)
 * i dot is an EXACT geometric circle in Brand Blue (#155DFC)!
 */
function buildEnglishLowercase({ swV = 3.4 }) {
  const g = new GeoBuilder(swV, 0.93);
  const yAsc = 4;
  const yX = 12;   // x-height top
  const yBase = 26; // baseline (x-height = 14u)
  const yDesc = 33; // descender for p
  const overshoot = 0.4; // +2.8% of 14u x-height -> R = 7.4u!
  const Rc = 7.0 + overshoot; // 7.4u pure circular bowl!
  const yMidBowl = (yX + yBase) / 2; // 19

  const kerns = [];
  let cx = 0;

  // l
  g.vLine(cx, yAsc, yBase);
  const gap1 = 6.4;
  kerns.push({ x1: cx + swV / 2, x2: cx + gap1 - swV / 2 });
  cx += gap1;

  // i (stem + exact Brand Blue circular dot aligned cleanly with ascender!)
  g.vLine(cx, yX, yBase);
  g.circleDot(cx, yAsc + 0.6, swV * 0.56, 'accent', 'i-dot', 6, 3);
  const gap2 = 6.4;
  kerns.push({ x1: cx + swV / 2, x2: cx + gap2 - swV / 2 });
  cx += gap2;

  // p: vertical descender stem + exact circle bowl centered at (cx + Rc, 19)
  g.vLine(cx, yX, yDesc);
  g.circleStroke(cx + Rc, yMidBowl, Rc, 'main', null, `R=${Rc}`);
  const endP = cx + Rc * 2;
  const gap3 = 5.6;
  kerns.push({ x1: endP + swV / 2, x2: endP + gap3 - swV / 2 });
  cx = endP + gap3;

  // l
  g.vLine(cx, yAsc, yBase);
  const gap4 = 5.6;
  kerns.push({ x1: cx + swV / 2, x2: cx + gap4 - swV / 2 });
  cx += gap4;

  // a: exact circle bowl + crisp right vertical stem (pure Futura/Bauhaus geometric 'a')
  g.circleStroke(cx + Rc, yMidBowl, Rc, 'main', null, `R=${Rc}`);
  g.vLine(cx + Rc * 2, yX, yBase);
  const endA = cx + Rc * 2;
  const gap5 = 6.4;
  kerns.push({ x1: endA + swV / 2, x2: endA + gap5 - swV / 2 });
  cx = endA + gap5;

  // b: vertical ascender stem + exact circle bowl
  g.vLine(cx, yAsc, yBase);
  g.circleStroke(cx + Rc, yMidBowl, Rc, 'main', null, `R=${Rc}`);
  const totalW = cx + Rc * 2;

  return {
    geo: g,
    width: totalW,
    height: 36,
    yCap: yX,
    yBase,
    yAsc,
    overshoot,
    kerningBands: kerns,
  };
}

/* ═══════════════════════════════════════════════════════════════════════
   SVG WRAPPERS & CONSTRUCTION BLUEPRINT (construction.svg)
   ═══════════════════════════════════════════════════════════════════════ */

function wrapSvg(viewBox, inner, width = null, height = null) {
  const sizeAttrs = width && height ? ` width="${width}" height="${height}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${sizeAttrs} fill="none">\n  ${inner.trim()}\n</svg>\n`;
}

function buildSymbolSvg(symGeo, colorMap) {
  // Symbol lives on 32×32 master grid; scale cleanly onto 100×100 viewBox (pad 4 -> 32*2.875 = 92)
  const scale = 2.875;
  const off = 4;
  const inner = `<g transform="translate(${off}, ${off}) scale(${scale})">\n    ${symGeo.render(colorMap)}\n  </g>`;
  return wrapSvg('0 0 100 100', inner);
}

function buildWordmarkSvg(wmObj, colorMap, pad = 4) {
  const vbW = fmt(wmObj.width + pad * 2);
  const vbH = fmt(wmObj.height + pad * 2);
  const inner = `<g transform="translate(${pad}, ${pad})">\n    ${wmObj.geo.render(colorMap)}\n  </g>`;
  return wrapSvg(`0 0 ${vbW} ${vbH}`, inner);
}

function buildLockupSvg({ symGeo, wmObj, colorMap, gap = 9, padX = 5, padY = 4, symYOffset = 0, textYOffset = 0 }) {
  const symW = 32;
  const totalH = Math.max(32, wmObj.height) + padY * 2;
  const totalW = padX * 2 + symW + gap + wmObj.width;
  const inner = `<g transform="translate(${fmt(padX)}, ${fmt(padY + symYOffset)})">
    ${symGeo.render(colorMap)}
  </g>
  <g transform="translate(${fmt(padX + symW + gap)}, ${fmt(padY + textYOffset)})">
    ${wmObj.geo.render(colorMap)}
  </g>`;
  return wrapSvg(`0 0 ${fmt(totalW)} ${fmt(totalH)}`, inner);
}

function buildAppIconSvg({ bgColor, symGeo, colorMap, border = null, scale = 22.8 }) {
  // 1024×1024 iOS squircle (rx=228)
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

/**
 * Architectural Construction Blueprint (construction.svg)
 * Shows unit grid, all construction circles/arcs, exact grid centers,
 * optical overshoot guides (+2.5%), horizontal/vertical stroke callout,
 * and area-based kerning bands across Symbol + 립랩 + LIPLAB/liplab!
 */
function buildConstructionSvg(c) {
  const U = 8; // 1 grid unit = 8px for crisp blueprint rendering
  const padL = 24;
  const padT = 38;
  const padR = 24;
  const padB = 34;

  const symX = 0;
  const koX = 32 + 10; // 42
  const enX = koX + Math.ceil(c.ko.width) + 12;
  const totalU = Math.ceil(enX + c.en.width) + 2;
  const rowsU = 36;

  const W = padL + totalU * U + padR;
  const H = padT + rowsU * U + padB;

  const parts = [];
  // Clean blueprint background
  parts.push(`<rect width="${W}" height="${H}" rx="12" fill="#FAFCFF" stroke="#DCE4F0" stroke-width="1"/>`);

  // Header metadata bar
  parts.push(`<text x="${padL}" y="23" font-family="Pretendard Variable, Pretendard, sans-serif" font-size="11.5" font-weight="700" fill="#101828">${c.code} ${c.title} · 기하 작도판</text>`);
  parts.push(`<text x="${W - padR}" y="23" text-anchor="end" font-family="ui-monospace, Consolas, monospace" font-size="10.5" fill="#4A5565">Grid 1u · V=${c.swV}u / H=${(c.swV * 0.93).toFixed(2)}u (-7%) · Overshoot +2.5% · ${c.grammarNote}</text>`);

  // Grid lines inside transform group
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

  // Horizontal optical guides (capline, baseline, +2.5% overshoot line)
  const guideY = (u, color, dash, label) => {
    const py = gy0 + u * U;
    return `<line x1="${gx0 - 6}" y1="${fmt(py)}" x2="${gx0 + totalU * U + 6}" y2="${fmt(py)}" stroke="${color}" stroke-width="0.9" stroke-dasharray="${dash}"/>
    <text x="${gx0 + totalU * U + 2}" y="${fmt(py - 3)}" text-anchor="end" font-family="ui-monospace, Consolas, monospace" font-size="8.5" fill="${color}">${label}</text>`;
  };
  parts.push(guideY(2, '#64748B', '3 3', 'y=2'));
  parts.push(guideY(30, '#64748B', '3 3', 'y=30 base'));
  parts.push(guideY(30.7, '#0EA5E9', '2 2', '+2.5% overshoot'));

  // Area-based kerning bands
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

  // Render actual shapes cleanly at 0.24 opacity + crisp thin outline/centerline, then overlay construction circles!
  const renderSection = (geo, offsetX, offsetY, colorMap) => {
    const tx = gx0 + offsetX * U;
    const ty = gy0 + offsetY * U;
    // Soft solid-stroke layer
    const shapeLayer = `<g transform="translate(${fmt(tx)}, ${fmt(ty)}) scale(${U})" opacity="0.22">${geo.render(colorMap)}</g>`;
    // Crisp dark skeleton centerline (0.9px) so exact grid intersections are visible!
    const skel = geo.elems
      .map((el) => {
        if (el.type === 'circle') {
          return `<circle cx="${fmt(el.cx)}" cy="${fmt(el.cy)}" r="${fmt(el.r)}" stroke="#101828" stroke-width="${fmt(1.1 / U)}" fill="none"/>`;
        }
        return `<path d="${el.d}" stroke="#101828" stroke-width="${fmt(1.2 / U)}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
      })
      .join('');
    const skelLayer = `<g transform="translate(${fmt(tx)}, ${fmt(ty)}) scale(${U})">${skel}</g>`;

    // Construction circles & grid-intersection centers
    const guides = geo.circles
      .map((ci) => {
        const px = tx + ci.cx * U;
        const py = ty + ci.cy * U;
        const pr = ci.r * U;
        let lbl = '';
        if (ci.label) {
          lbl = `<text x="${fmt(px + (ci.labelDx ?? 4))}" y="${fmt(py + (ci.labelDy ?? -4))}" font-family="ui-monospace, Consolas, monospace" font-size="8.5" font-weight="600" fill="#155DFC">${ci.label}</text>`;
        }
        return `<circle cx="${fmt(px)}" cy="${fmt(py)}" r="${fmt(pr)}" stroke="#155DFC" stroke-opacity="0.48" stroke-width="0.9" stroke-dasharray="3 2.5" fill="none"/>
        <circle cx="${fmt(px)}" cy="${fmt(py)}" r="2.2" fill="#155DFC"/>${lbl}`;
      })
      .join('');

    // Grid endpoints (tiny hollow crisp markers)
    const pts = geo.points
      .map((pt) => `<circle cx="${fmt(tx + pt.x * U)}" cy="${fmt(ty + pt.y * U)}" r="1.6" fill="#FFFFFF" stroke="#0EA5E9" stroke-width="1"/>`)
      .join('');

    return shapeLayer + skelLayer + `<g>${guides}${pts}</g>`;
  };

  parts.push(renderSection(c.symGeo, symX, 0, c.colors));
  parts.push(renderSection(c.ko.geo, koX, 0, c.colors));
  parts.push(renderSection(c.en.geo, enX, c.enOffsetY ?? 0, c.colors));

  // Bottom section labels
  const footY = H - 12;
  parts.push(`<text x="${gx0 + 16 * U}" y="${footY}" text-anchor="middle" font-family="Pretendard Variable, sans-serif" font-size="10" font-weight="600" fill="#4A5565">심볼 (32×32 격자)</text>`);
  parts.push(`<text x="${gx0 + (koX + c.ko.width / 2) * U}" y="${footY}" text-anchor="middle" font-family="Pretendard Variable, sans-serif" font-size="10" font-weight="600" fill="#4A5565">한글 '립랩' (면적 자간 · ${c.koNote})</text>`);
  parts.push(`<text x="${gx0 + (enX + c.en.width / 2) * U}" y="${footY}" text-anchor="middle" font-family="Pretendard Variable, sans-serif" font-size="10" font-weight="600" fill="#4A5565">영문 '${c.enLabel}' (면적 자간 · ${c.enNote})</text>`);

  return wrapSvg(`0 0 ${W} ${H}`, parts.join('\n  '), W, H);
}

/* ═══════════════════════════════════════════════════════════════════════
   ASSEMBLE ALL 3 CONCEPTS
   ═══════════════════════════════════════════════════════════════════════ */

const CONCEPTS = [
  {
    id: '1',
    code: '01',
    title: '열린 입술 · 소리 호',
    swV: 3.8,
    enLabel: 'LIPLAB',
    grammarNote: '동심 입술 반원(R=8u)·소리 4분원(R=6√2)',
    koNote: 'ㅂ R=4u + 접선 웃는 원호',
    enNote: 'P/B 반원 · A 정점 +2.5%',
    symGeo: buildSymbol1Geo(3.8),
    ko: buildKoreanRipRap({ swV: 3.8, rRieul: 2.5, rBieup: 4, bieupSmile: true, syllableGap: 7.0 }),
    en: buildEnglishUppercase({ swV: 3.8, rCorner: 2, tracking: 0 }),
    enOffsetY: 0,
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
    title: '원호 말풍선',
    swV: 4.0,
    enLabel: 'LIPLAB',
    grammarNote: '외곽 R=11u · 입 반원 R=5.5u · ㅂ R=5u',
    koNote: 'ㅂ 하단 R=5u 4분원',
    enNote: '단색 #155DFC · 직교+반원',
    symGeo: buildSymbol2Geo(4.2),
    ko: buildKoreanRipRap({ swV: 4.0, rRieul: 2.0, rBieup: 5, bieupSmile: false, syllableGap: 7.2 }),
    en: buildEnglishUppercase({ swV: 4.0, rCorner: 0, tracking: 0.4 }),
    enOffsetY: 0,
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
    title: '파형 입술 원호',
    swV: 3.4,
    enLabel: 'liplab',
    grammarNote: '입술 4분원 R=8√2 · 파형 접선 4분원 R=7√2',
    koNote: 'ㅂ R=4u 4분원',
    enNote: 'p·a·b 정원 +2.5% · i 점 파랑',
    symGeo: buildSymbol3Geo(3.6),
    ko: buildKoreanRipRap({ swV: 3.4, rRieul: 1.5, rBieup: 4, bieupSmile: false, syllableGap: 6.6 }),
    en: buildEnglishLowercase({ swV: 3.4 }),
    enOffsetY: -1,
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

  // 1. symbol.svg
  fs.writeFileSync(path.join(dir, 'symbol.svg'), buildSymbolSvg(c.symGeo, c.colors));

  // 2. wordmark-ko.svg
  fs.writeFileSync(path.join(dir, 'wordmark-ko.svg'), buildWordmarkSvg(c.ko, c.colors, 4));

  // 3. wordmark-en.svg
  fs.writeFileSync(path.join(dir, 'wordmark-en.svg'), buildWordmarkSvg(c.en, c.colors, 4));

  // 4. lockup-ko.svg
  fs.writeFileSync(
    path.join(dir, 'lockup-ko.svg'),
    buildLockupSvg({ symGeo: c.symGeo, wmObj: c.ko, colorMap: c.colors, gap: 8.5 })
  );

  // 5. lockup-en.svg
  fs.writeFileSync(
    path.join(dir, 'lockup-en.svg'),
    buildLockupSvg({
      symGeo: c.symGeo,
      wmObj: c.en,
      colorMap: c.colors,
      gap: 9.0,
      textYOffset: c.enOffsetY,
    })
  );

  // 6. app-icon.svg
  fs.writeFileSync(
    path.join(dir, 'app-icon.svg'),
    buildAppIconSvg({
      bgColor: c.appIconBg,
      symGeo: c.symGeo,
      colorMap: c.appIconColors,
      border: c.appIconBorder,
      scale: 23.0,
    })
  );

  // 7. mono.svg
  fs.writeFileSync(
    path.join(dir, 'mono.svg'),
    buildLockupSvg({ symGeo: c.symGeo, wmObj: c.ko, colorMap: c.monoColors, gap: 8.5 })
  );

  // 8. construction.svg (NEW! Architectural geometric blueprint!)
  fs.writeFileSync(path.join(dir, 'construction.svg'), buildConstructionSvg(c));

  // Reversed helper SVGs for index.html
  fs.writeFileSync(
    path.join(REV_DIR, `lockup-ko-rev-${c.id}.svg`),
    buildLockupSvg({ symGeo: c.symGeo, wmObj: c.ko, colorMap: c.revColors, gap: 8.5 })
  );
  fs.writeFileSync(
    path.join(REV_DIR, `lockup-en-rev-${c.id}.svg`),
    buildLockupSvg({
      symGeo: c.symGeo,
      wmObj: c.en,
      colorMap: c.revColors,
      gap: 9.0,
      textYOffset: c.enOffsetY,
    })
  );
  fs.writeFileSync(path.join(REV_DIR, `symbol-rev-${c.id}.svg`), buildSymbolSvg(c.symGeo, c.revColors));

  console.log(`Built pure-geometric concept ${c.id} (${c.title})`);
}
