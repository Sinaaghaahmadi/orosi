/* The main page's pictures, as SVG markup. Ported from design/redesign/index.html; rendered once, on the server. */
import { CITIES, ctrl, TEHRAN } from './geo';
import { rng, type Rnd } from './rng';

export const GL = ['#a3172f', '#1ba7a8', '#2546b0', '#e3a628', '#0f7c63', '#6e1f5a'];
const pick = (rnd: Rnd) => GL[Math.floor(rnd() * GL.length)];

/* ---------- the orosi window ---------- */
const X0 = 22,
  X1 = 578,
  AY = 240,
  MID = 540,
  BOT = 878;
const arch = `M${X0} ${AY}C${X0} 100 190 40 300 22C410 40 ${X1} 100 ${X1} ${AY}`;
const opening = `${arch}L${X1} ${BOT}L${X0} ${BOT}Z`;
export function cells(
  rnd: Rnd,
  x0: number,
  y0: number,
  cols: number,
  rows: number,
  w: number,
  h: number,
) {
  let s = '',
    l = '';
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * w,
        y = y0 + r * h,
        a = pick(rnd),
        b = pick(rnd),
        cx = x + w / 2,
        cy = y + h / 2;
      s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${a}"/><polygon points="${cx},${y + 6} ${x + w - 6},${cy} ${cx},${y + h - 6} ${x + 6},${cy}" fill="${b}"/><rect x="${cx - 7}" y="${cy - 7}" width="14" height="14" fill="#f4dea2" transform="rotate(45 ${cx} ${cy})"/>`;
      l += `<polygon points="${cx},${y + 6} ${x + w - 6},${cy} ${cx},${y + h - 6} ${x + 6},${cy}"/>`;
    }
  for (let c = 0; c <= cols; c++)
    l += `<line x1="${x0 + c * w}" y1="${y0}" x2="${x0 + c * w}" y2="${y0 + rows * h}"/>`;
  for (let r = 0; r <= rows; r++)
    l += `<line x1="${x0}" y1="${y0 + r * h}" x2="${x0 + cols * w}" y2="${y0 + r * h}"/>`;
  return `<g opacity=".88">${s}</g><rect x="${x0}" y="${y0}" width="${cols * w}" height="${rows * h}" fill="url(#sheen)"/><g fill="none" stroke="#d8b46a" stroke-width="3">${l}</g>`;
}
function fan() {
  const cx = 300,
    cy = AY,
    R = 320;
  let s = '',
    l = '';
  for (let i = 0; i < 14; i++) {
    const a0 = Math.PI + (i * Math.PI) / 14,
      a1 = a0 + Math.PI / 14;
    const p0 = [cx + R * Math.cos(a0), cy + R * Math.sin(a0)],
      p1 = [cx + R * Math.cos(a1), cy + R * Math.sin(a1)];
    s += `<path d="M${cx} ${cy}L${p0}A${R} ${R} 0 0 1 ${p1}Z" fill="${i % 2 ? '#2546b0' : i % 4 ? '#a3172f' : '#1ba7a8'}"/>`;
    l += `<line x1="${cx}" y1="${cy}" x2="${p0[0]}" y2="${p0[1]}"/>`;
  }
  return `<g clip-path="url(#archc)"><g opacity=".88">${s}<path d="M${cx - 170} ${cy}A170 170 0 0 1 ${cx + 170} ${cy}Z" fill="#0f7c63" opacity=".8"/><path d="M${cx - 84} ${cy}A84 84 0 0 1 ${cx + 84} ${cy}Z" fill="#e3a628"/></g><rect x="0" y="0" width="600" height="${AY}" fill="url(#sheen)"/><g fill="none" stroke="#d8b46a" stroke-width="3">${l}<path d="M${cx - 170} ${cy}A170 170 0 0 1 ${cx + 170} ${cy}M${cx - 84} ${cy}A84 84 0 0 1 ${cx + 84} ${cy}"/></g></g>`;
}
function view(rnd: Rnd) {
  let s = `<rect x="0" y="${AY}" width="600" height="${BOT - AY}" fill="url(#sky)"/><circle cx="455" cy="640" r="20" fill="#f4dea2"/><circle cx="455" cy="640" r="46" fill="#f4dea2" opacity=".08"/>`;
  s += `<path d="M0 760L80 712 150 735 240 690 330 728 420 700 520 740 600 716V${BOT}H0Z" fill="#1c2350"/><path d="M0 735L40 726 95 742" fill="none" stroke="#e7e9f5" stroke-opacity=".25" stroke-width="2"/>`;
  let x = 10;
  while (x < 590) {
    const w = 30 + rnd() * 40,
      h = 40 + rnd() * 70;
    if (x < 230 || x > 370) {
      s += `<rect x="${x}" y="${BOT - h}" width="${w}" height="${h}" fill="#0c0f26"/>`;
      for (let i = 0; i < 4; i++)
        if (rnd() > 0.5)
          s += `<rect x="${x + 5 + rnd() * (w - 12)}" y="${BOT - h + 8 + rnd() * (h - 20)}" width="4" height="5" fill="#e3a628" opacity=".7"/>`;
    }
    x += w + 4;
  }
  s += `<path d="M250 ${BOT}V640L272 610H328L350 640V${BOT}Z" fill="#141838"/><path d="M300 580V610" stroke="#d8b46a" stroke-width="2"/><path d="M272 610H328" stroke="#d8b46a" stroke-width="2"/>`;
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 4; c++)
      s += `<rect x="${260 + c * 21}" y="${652 + r * 27}" width="13" height="15" fill="${rnd() > 0.15 ? '#f4dea2' : '#262b55'}"/>`;
  return s;
}
export function windowSvg() {
  const rnd = rng(7);
  return `<defs><clipPath id="openc"><path d="${opening}"/></clipPath><clipPath id="archc"><path d="${arch}Z"/></clipPath>
<linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#060818"/><stop offset="1" stop-color="#26306a"/></linearGradient>
<linearGradient id="wood" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2a160d"/><stop offset=".5" stop-color="#4a2814"/><stop offset="1" stop-color="#22120a"/></linearGradient></defs>
<g clip-path="url(#openc)">${view(rnd)}${cells(rnd, X0, AY, 6, 3, (X1 - X0) / 6, (MID - AY) / 3)}${fan()}
<g id="sash"><rect x="${X0}" y="${MID - 8}" width="${X1 - X0}" height="16" fill="url(#wood)"/>${cells(rnd, X0, MID + 8, 6, 4, (X1 - X0) / 6, (BOT - MID - 8) / 4)}<rect x="${X0}" y="${MID - 3}" width="${X1 - X0}" height="3" fill="#f4dea2"/><rect x="270" y="${MID + 12}" width="60" height="8" rx="4" fill="#d8b46a"/></g></g>
<path d="${opening}" fill="none" stroke="url(#wood)" stroke-width="40"/>
<path d="${opening}" fill="none" stroke="#d8b46a" stroke-width="3" pathLength="1" class="draw"/>
<path d="M${X0 - 14} ${AY + 2}C${X0 - 14} 92 186 26 300 7C414 26 ${X1 + 14} 92 ${X1 + 14} ${AY + 2}V${BOT + 16}H${X0 - 14}Z" fill="none" stroke="#7d5d27" stroke-width="1.5"/>
<rect x="-10" y="${BOT + 16}" width="620" height="16" rx="3" fill="url(#wood)"/><rect x="-10" y="${BOT + 16}" width="620" height="2" fill="#d8b46a"/>`;
}

/* ---------- tower: Tehran neoclassical stone tower ---------- */
export function towerSvg() {
  const rnd = rng(19);
  const FL = 12,
    FH = 38,
    TOP = 170,
    BX0 = 62,
    BX1 = 338,
    UN = 24;
  const rank: number[] = [];
  [...Array(UN)]
    .map((_, i) => [rnd(), i])
    .sort((a, b) => a[0] - b[0])
    .forEach((x, k) => {
      rank[x[1]] = k;
    });
  let t = `<defs><linearGradient id="stone" x1="0" x2="1"><stop offset="0" stop-color="#cdbb96"/><stop offset=".55" stop-color="#a8936b"/><stop offset="1" stop-color="#6b5a3e"/></linearGradient>
<linearGradient id="stoneUp" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#f4dea2" stop-opacity=".35"/><stop offset=".5" stop-color="#f4dea2" stop-opacity="0"/></linearGradient>
<linearGradient id="mtn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c3566"/><stop offset="1" stop-color="#141a3c"/></linearGradient>
<radialGradient id="fadeG" cx=".5" cy=".55" r=".6"><stop offset=".55" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient><mask id="fade"><rect width="400" height="760" fill="url(#fadeG)"/></mask><pattern id="bal" width="7" height="12" patternUnits="userSpaceOnUse"><rect width="7" height="12" fill="none"/><path d="M3.5 2v9" stroke="#8e7a57" stroke-width="2.2"/></pattern></defs>`;
  /* Alborz with snow, Milad tower far away */
  t += `<g mask="url(#fade)"><path d="M0 330L60 270 110 300 170 230 230 285 290 245 350 290 400 260V760H0Z" fill="url(#mtn)"/>
<path d="M150 250l20-20 18 17-8 4-10-8-12 12ZM272 262l18-17 16 15-7 3-9-7Z" fill="#e7e9f5" opacity=".55"/>
<g fill="#10142f"><rect x="26" y="420" width="4" height="200"/><ellipse cx="28" cy="440" rx="12" ry="7"/><path d="M28 360v60" stroke="#10142f" stroke-width="2"/></g>
<rect x="0" y="560" width="62" height="200" fill="#0d1028"/><rect x="338" y="520" width="62" height="240" fill="#0d1028"/></g>`;
  /* body */
  t += `<rect x="${BX0}" y="${TOP}" width="${BX1 - BX0}" height="${FL * FH}" fill="url(#stone)"/>`;
  /* pilasters */
  for (const x of [BX0, 194, BX1 - 12])
    t += `<rect x="${x}" y="${TOP}" width="12" height="${FL * FH}" fill="#ddd0b0"/><rect x="${x + 9}" y="${TOP}" width="3" height="${FL * FH}" fill="#8e7a57" opacity=".5"/>`;
  for (let f = 0; f < FL; f++) {
    const y = TOP + f * FH;
    t += `<rect x="${BX0 - 4}" y="${y + FH - 5}" width="${BX1 - BX0 + 8}" height="4" fill="#ddd0b0"/>`;
    if (f % 4 === 3)
      t += `<rect x="${BX0 - 10}" y="${y + FH - 7}" width="${BX1 - BX0 + 20}" height="7" fill="#d9caa6"/><rect x="${BX0 - 10}" y="${y + FH}" width="${BX1 - BX0 + 20}" height="2" fill="#6d5c3f"/>`;
    [
      [80, 132],
      [214, 266],
    ].forEach((xs, half) => {
      const u = (FL - 1 - f) * 2 + half;
      xs.forEach((x) => {
        const w = 44,
          h = 26,
          wy = y + 6;
        t += `<rect class="halo" data-r="${rank[u]}" x="${x - 6}" y="${wy - 6}" width="${w + 12}" height="${h + 12}" rx="6"/><path class="win" data-r="${rank[u]}" d="M${x} ${wy + h}V${wy + 8}Q${x + w / 2} ${wy - 4} ${x + w} ${wy + 8}V${wy + h}Z"/><path d="M${x + w / 2} ${wy + 1}V${wy + h}" stroke="#6d5c3f" stroke-width="1.2"/>`;
      });
      t += `<rect x="${xs[0] - 4}" y="${y + FH - 14}" width="${xs[1] + 48 - xs[0]}" height="9" fill="url(#bal)"/><rect x="${xs[0] - 4}" y="${y + FH - 15}" width="${xs[1] + 48 - xs[0]}" height="2" fill="#ddd0b0"/>`;
    });
  }
  /* crown: penthouse with arches, cornice and parapet */
  t += `<rect x="${BX0 + 14}" y="${TOP - 70}" width="${BX1 - BX0 - 28}" height="70" fill="url(#stone)"/>`;
  for (let i = 0; i < 5; i++) {
    const x = BX0 + 30 + i * 48;
    t += `<path d="M${x} ${TOP - 6}V${TOP - 44}Q${x + 16} ${TOP - 62} ${x + 32} ${TOP - 44}V${TOP - 6}Z" fill="#f4dea2" opacity=".85"/>`;
  }
  t += `<rect x="${BX0 - 8}" y="${TOP - 8}" width="${BX1 - BX0 + 16}" height="10" fill="#d9caa6"/><rect x="${BX0 + 4}" y="${TOP - 80}" width="${BX1 - BX0 - 8}" height="12" fill="#d9caa6"/>
<path d="M${BX0 + 30} ${TOP - 80}V${TOP - 96}H${BX1 - 30}V${TOP - 80}" fill="#e2d2ad"/><path d="M170 ${TOP - 96}Q200 ${TOP - 128} 230 ${TOP - 96}Z" fill="#d8b46a"/><path d="M200 ${TOP - 128}V${TOP - 142}" stroke="#d8b46a" stroke-width="2"/>`;
  /* lobby: double-height with columns and arched gate */
  const LY = TOP + FL * FH;
  t += `<rect x="${BX0 - 6}" y="${LY}" width="${BX1 - BX0 + 12}" height="${745 - LY}" fill="#e6d7b5"/>`;
  for (const x of [78, 118, 262, 302])
    t += `<rect x="${x}" y="${LY + 8}" width="16" height="${745 - LY - 14}" fill="#f6ecd4"/><rect x="${x - 3}" y="${LY + 4}" width="22" height="6" fill="#fff4da"/><rect x="${x + 11}" y="${LY + 10}" width="5" height="${745 - LY - 18}" fill="#a8936d" opacity=".5"/>`;
  t += `<path d="M160 745V${LY + 40}Q200 ${LY + 4} 240 ${LY + 40}V745Z" fill="#f4dea2"/><path d="M200 ${LY + 16}V745" stroke="#b38c43" stroke-width="1.5"/>
<rect x="${BX0 - 6}" y="${LY}" width="${BX1 - BX0 + 12}" height="${745 - LY}" fill="url(#stoneUp)"/>
<rect x="30" y="745" width="340" height="12" fill="#d8b46a"/><rect x="0" y="757" width="400" height="3" fill="#7d5d27"/>`;
  return t;
}

/* ---------- seals: embossed 3D wax ---------- */
const SEALS = [
  ['#a3172f', '#e2576e', '#4d0815', 'arch'],
  ['#0f6b54', '#3fb592', '#032a1f', 'star'],
  ['#1f3c99', '#5b7fe0', '#0a1748', 'scale'],
];
const EMB: Record<string, string> = {
  arch: '<path d="M47 75V57C47 48 54 44 60 40C66 44 73 48 73 57V75Z" fill="none" stroke-width="3"/><path d="M47 57H73M60 57V75M60 57L52 48M60 57V42M60 57L68 48" fill="none" stroke-width="2.2"/>',
  star: '<rect x="46" y="46" width="28" height="28" stroke-width="2"/><rect x="46" y="46" width="28" height="28" stroke-width="2" transform="rotate(45 60 60)"/><circle cx="60" cy="60" r="6" fill="none" stroke-width="2"/>',
  scale:
    '<path d="M60 40V78M50 80H70M44 47H76M44 47L37 63M44 47L51 63M76 47L69 63M76 47L83 63" fill="none" stroke-width="2.6"/><path d="M36 63Q44 71 52 63ZM68 63Q76 71 84 63Z" stroke-width="2"/><circle cx="60" cy="40" r="3"/>',
};
export function sealSvg(k: number, label: string) {
  const [c, lt, dk, em] = SEALS[k],
    id = 's' + k,
    rnd = rng(101 + k * 37);
  const pts: number[][] = [];
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2,
      r = 50 + rnd() * 7;
    pts.push([60 + r * Math.cos(a), 60 + r * Math.sin(a)]);
  }
  let d =
    'M' +
    pts.map((p, i) => {
      const q = pts[(i + 1) % pts.length];
      return `${((p[0] + q[0]) / 2).toFixed(1)} ${((p[1] + q[1]) / 2).toFixed(1)}`;
    })[pts.length - 1];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    d += `Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${((p[0] + q[0]) / 2).toFixed(1)} ${((p[1] + q[1]) / 2).toFixed(1)}`;
  });
  const g = (fill: string, stroke: string, dx: number, dy: number, op: number) =>
    `<g transform="translate(${dx} ${dy})" fill="${fill}" stroke="${stroke}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}">${EMB[em]}<text style="font-family:var(--font-ui)" font-weight="800" font-size="9.5" stroke="none"><textPath href="#${id}t" startOffset="50%" text-anchor="middle">${label} · اُرُسی</textPath></text></g>`;
  return `<svg viewBox="-6 -6 132 132" aria-hidden="true"><defs>
<radialGradient id="${id}w" cx=".34" cy=".3" r=".8"><stop offset="0" stop-color="${lt}"/><stop offset=".45" stop-color="${c}"/><stop offset="1" stop-color="${dk}"/></radialGradient>
<radialGradient id="${id}i" cx=".7" cy=".72" r=".85"><stop offset="0" stop-color="${lt}" stop-opacity=".9"/><stop offset=".5" stop-color="${c}"/><stop offset="1" stop-color="${dk}"/></radialGradient>
<radialGradient id="${id}s" cx=".5" cy=".5" r=".5"><stop offset=".6" stop-color="#3a2408" stop-opacity=".45"/><stop offset="1" stop-color="#3a2408" stop-opacity="0"/></radialGradient>
<path id="${id}t" d="M60 92A32 32 0 1 1 60.01 92"/></defs>
<ellipse cx="64" cy="67" rx="62" ry="60" fill="url(#${id}s)"/>
<path d="${d}Z" fill="url(#${id}w)"/>
<circle cx="60" cy="60" r="43" fill="${dk}" opacity=".55"/><circle cx="60" cy="60" r="42" fill="url(#${id}i)"/>
<circle cx="60" cy="60" r="42" fill="none" stroke="${lt}" stroke-width="1.5" stroke-dasharray="70 200" stroke-dashoffset="-150" opacity=".8"/>
<circle cx="60" cy="60" r="25" fill="none" stroke="${dk}" stroke-width="1" opacity=".5"/>
${g(dk, dk, 1.1, 1.1, 0.85)}${g(lt, lt, -0.8, -0.8, 0.9)}${g(c, c, 0, 0, 1)}
<ellipse cx="30" cy="26" rx="8" ry="4" fill="#fff" opacity=".3" transform="rotate(-35 30 26)"/><circle cx="31" cy="40" r="2.2" fill="#fff" opacity=".45"/></svg>`;
}

/* ---------- the twelve signs of the zodiac ---------- */
export const ZODIAC = [
  '<path d="M8 15C7 7 17 6 20 17C23 6 33 7 32 15"/><path d="M8 15c0 3 4 4 5 1M32 15c0 3-4 4-5 1"/><path d="M20 17V34"/>',
  '<circle cx="20" cy="25" r="8"/><path d="M7 8c2 9 24 9 26 0"/>',
  '<path d="M9 8Q20 13 31 8M9 32Q20 27 31 32M15 10.5v19M25 10.5v19"/>',
  '<path d="M32 15C28 8 14 8 9 14"/><circle cx="12" cy="15.5" r="3.5"/><path d="M8 25c4 7 18 7 23 1"/><circle cx="28" cy="24.5" r="3.5"/>',
  '<circle cx="12" cy="23" r="5"/><path d="M16 21C13 10 27 6 28 14c1 8-7 11-3 17 2 3 5 2 7 0"/>',
  '<path d="M20 35V7"/><path d="M20 12c-4-1-6-4-6-7 4 1 6 3 6 7ZM20 12c4-1 6-4 6-7-4 1-6 3-6 7ZM20 19c-4-1-6-4-6-7 4 1 6 3 6 7ZM20 19c4-1 6-4 6-7-4 1-6 3-6 7ZM20 26c-4-1-6-4-6-7 4 1 6 3 6 7ZM20 26c4-1 6-4 6-7-4 1-6 3-6 7Z"/>',
  '<path d="M20 6v28M13 34h14M8 11h24M8 11l-4 11M8 11l4 11M32 11l-4 11M32 11l4 11M3 22q5 6 10 0ZM27 22q5 6 10 0Z"/><circle class="f" cx="20" cy="6" r="1.8"/>',
  '<path d="M5 14v14M5 16c0-6 7-6 7 0v12M12 16c0-6 7-6 7 0v11c0 5 6 6 9 2"/><path d="M24 27l5 2-1-5"/>',
  '<path d="M9 31L31 9M23 9h8v8"/><path d="M8 18c4-7 10-10 14-10M18 32c7-4 10-10 10-14"/><path d="M8 18l10 14"/>',
  '<path d="M14 9c-5 5-4 13 1 15M26 9c5 5 4 13-1 15"/><path d="M15 24c0 6 2 8 5 8s5-2 5-8c0-3-2-5-5-5s-5 2-5 5Z"/><path d="M18 32l2 4 2-4"/>',
  '<path d="M5 17l5-4 5 4 5-4 5 4 5-4 5 4M5 27l5-4 5 4 5-4 5 4 5-4 5 4"/>',
  '<path d="M7 13c6-6 15-6 21 0-6 6-15 6-21 0Z"/><path d="M28 13l5-4v8Z"/><path d="M33 27c-6-6-15-6-21 0 6 6 15 6 21 0Z"/><path d="M12 27l-5-4v8Z"/><circle class="f" cx="12" cy="12" r="1.2"/><circle class="f" cx="28" cy="26" r="1.2"/>',
];

/* ---------- owners abroad ---------- */
export function globeSvg(names: string[], tehran: string) {
  const rnd = rng(57);
  const C = CITIES,
    TH = TEHRAN;
  let g = `<path d="M-20 300Q500 160 1020 300" fill="none" stroke="#d8b46a" stroke-opacity=".25"/>`;
  for (let i = 0; i < 60; i++) {
    const x = i * 17 + 5;
    g += `<circle cx="${x}" cy="${300 - 140 * Math.sin((Math.PI * (x + 20)) / 1040) + (rnd() * 16 - 8)}" r="${rnd() * 1.4 + 0.4}" fill="#efe6d2" opacity="${rnd() * 0.5 + 0.1}"/>`;
  }
  C.forEach((c, i) => {
    const [mx, my] = ctrl(c);
    g += `<path class="arc" pathLength="1" d="M${TH[0]} ${TH[1]}Q${mx} ${my} ${c[0]} ${c[1]}"/><circle cx="${c[0]}" cy="${c[1]}" r="5" fill="#d8b46a"/><text class="c${i}" x="${c[0]}" y="${c[1] + 28}" text-anchor="middle" fill="#efe6d2" font-size="17" style="font-family:var(--font-ui);paint-order:stroke;stroke:#080a1a;stroke-width:4px">${names[i]}</text>`;
  });
  g += `<circle cx="${TH[0]}" cy="${TH[1]}" r="18" fill="#e3a628" opacity=".18"/><circle cx="${TH[0]}" cy="${TH[1]}" r="8" fill="#f4dea2"/><text x="${TH[0]}" y="${TH[1] - 24}" text-anchor="middle" fill="#f4dea2" font-size="20" font-weight="700" style="font-family:var(--font-ui);paint-order:stroke;stroke:#080a1a;stroke-width:4px">${tehran}</text><g id="pings"></g><g id="pkt" opacity="0"><circle r="16" fill="#f4dea2" opacity=".18"/><circle r="6" fill="#fff4cf"/></g>`;
  return g;
}
