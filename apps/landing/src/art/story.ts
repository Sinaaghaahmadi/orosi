/* The story page's paintings, as SVG markup. Ported from design/redesign/story.html; rendered once, on the server. */
/* eslint-disable prefer-const */
import { rng } from './rng';

const PARTS: { at: [number, number]; d: string }[] = [
  { at: [200, 70], d: 'M60 150C60 90 130 55 200 40C270 55 340 90 340 150Z' },
  { at: [200, 158], d: 'M56 150H344V166H56Z' },
  { at: [130, 350], d: 'M60 300H340V460H60Z' },
  { at: [270, 230], d: 'M206 170H336V296H206Z' },
  { at: [200, 380], d: 'M194 166H206V462H194Z' },
  { at: [60, 300], d: 'M50 166H62V462H50ZM338 166H350V462H338Z' },
  { at: [200, 476], d: 'M40 462H360V490H40Z' },
  { at: [345, 300], d: 'M338 290H356V310H338Z' },
];

export type StoryArt = Record<
  'hero' | 'p1' | 'n1' | 'n2' | 'n3' | 'p3' | 'p4' | 'p5' | 'p6' | 'p7' | 'p8' | 'p9' | 'p10',
  string
>;

/** `num` formats the pin numbers in the reader's digits. */
export function storyArt(num: (n: number) => string): StoryArt {
  const A = {} as StoryArt;
  let rnd = rng(11);
  const GL = ['#a3172f', '#1ba7a8', '#2546b0', '#e3a628', '#0f7c63', '#6e1f5a'];
  const pick = () => GL[Math.floor(rnd() * GL.length)];
  /* a reusable orosi: x,y,w,h, sashes n, lift 0..1 */
  function orosi(x: number, y: number, w: number, h: number, n: number, lift = 0, gray = 0) {
    let s = '';
    const ah = h * 0.28,
      sh = (h - ah) / 2,
      lw = w / n;
    const col = () => (gray ? ['#555', '#666', '#777', '#5d5d5d'][Math.floor(rnd() * 4)] : pick());
    const arch = `M${x} ${y + ah}C${x} ${y + ah * 0.35} ${x + w * 0.3} ${y + ah * 0.1} ${x + w / 2} ${y}C${x + w * 0.7} ${y + ah * 0.1} ${x + w} ${y + ah * 0.35} ${x + w} ${y + ah}Z`;
    const id = 'a' + Math.floor(rnd() * 1e9);
    s += `<clipPath id="${id}"><path d="${arch}"/></clipPath><g clip-path="url(#${id})">`;
    const cx = x + w / 2,
      cy = y + ah,
      R = w * 0.75;
    for (let i = 0; i < 12; i++) {
      const a0 = Math.PI + (i * Math.PI) / 12,
        a1 = a0 + Math.PI / 12;
      s += `<path d="M${cx} ${cy}L${cx + R * Math.cos(a0)} ${cy + R * Math.sin(a0)}L${cx + R * Math.cos(a1)} ${cy + R * Math.sin(a1)}Z" fill="${gray ? '#5a5a5a' : i % 2 ? '#2546b0' : '#a3172f'}" stroke="#d8b46a" stroke-width="1"/>`;
    }
    s += `<circle cx="${cx}" cy="${cy}" r="${w * 0.16}" fill="${gray ? '#777' : '#e3a628'}" stroke="#d8b46a"/></g>`;
    const grid = (gx: number, gy: number, gw: number, gh: number) => {
      let g = '';
      const cw = gw / 2,
        ch = gh / 3;
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < 2; c++) {
          const xx = gx + c * cw,
            yy = gy + r * ch;
          g += `<rect x="${xx}" y="${yy}" width="${cw}" height="${ch}" fill="${col()}" stroke="#d8b46a" stroke-width="1"/><polygon points="${xx + cw / 2},${yy + 2} ${xx + cw - 2},${yy + ch / 2} ${xx + cw / 2},${yy + ch - 2} ${xx + 2},${yy + ch / 2}" fill="${col()}" stroke="#d8b46a" stroke-width=".8"/>`;
        }
      return g;
    };
    for (let i = 0; i < n; i++) s += grid(x + i * lw, y + ah, lw, sh);
    s += `<g transform="translate(0 ${-lift * sh})">`;
    for (let i = 0; i < n; i++) s += grid(x + i * lw, y + ah + sh, lw, sh);
    s += `<rect x="${x}" y="${y + ah + sh - 2}" width="${w}" height="4" fill="#4a2814"/></g>`;
    s += `<path d="${arch.replace('Z', '')}L${x + w} ${y + h}L${x} ${y + h}Z" fill="url(#sheen)" opacity=".6"/>`;
    s += `<path d="${arch.replace('Z', '')}L${x + w} ${y + h}L${x} ${y + h}Z" fill="none" stroke="url(#wood)" stroke-width="${Math.max(4, w * 0.05)}"/><path d="${arch.replace('Z', '')}L${x + w} ${y + h}L${x} ${y + h}Z" fill="none" stroke="#d8b46a" stroke-width="1.2"/>`;
    for (let i = 1; i < n; i++)
      s += `<line x1="${x + i * lw}" y1="${y + ah}" x2="${x + i * lw}" y2="${y + h}" stroke="#4a2814" stroke-width="3"/>`;
    return s;
  }

  /* hero: dark hall, orosi wall, light beams on floor */
  {
    let s = `<defs><linearGradient id="hw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14183a"/><stop offset="1" stop-color="#0a0c1f"/></linearGradient><linearGradient id="fl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a1430"/><stop offset="1" stop-color="#080a1a"/></linearGradient></defs>
<rect width="1600" height="1000" fill="url(#hw)"/><rect y="700" width="1600" height="300" fill="url(#fl)"/>`;
    for (let i = 0; i < 5; i++) {
      const x = 40 + i * 200;
      s += orosi(x, 120, 170, 560, 2, 0);
    }
    s += `<g opacity=".55">`;
    for (let i = 0; i < 5; i++)
      for (let k = 0; k < 4; k++) {
        const x0 = 40 + i * 200 + k * 42,
          c = GL[(i + k) % GL.length];
        s += `<polygon points="${x0},700 ${x0 + 40},700 ${x0 - 160 + k * 12},1000 ${x0 - 230 + k * 12},1000" fill="${c}" opacity=".35"/>`;
      }
    s += `</g>`;
    s += `<rect width="1600" height="1000" fill="url(#hfade)"/><defs><linearGradient id="hfade" x1="0" x2="1"><stop offset="0" stop-color="#080a1a" stop-opacity="0"/><stop offset=".5" stop-color="#080a1a" stop-opacity=".1"/><stop offset=".75" stop-color="#080a1a" stop-opacity=".9"/></linearGradient></defs>`;
    A.hero = s;
  }

  /* 1 courtyard house */
  {
    let s =
      `<rect width="500" height="400" fill="#0f1433"/><circle cx="420" cy="60" r="26" fill="#f4dea2"/><circle cx="420" cy="60" r="50" fill="#f4dea2" opacity=".08"/>
<rect x="0" y="120" width="500" height="200" fill="#c8ab7c"/><rect x="0" y="120" width="500" height="10" fill="#e3cfa6"/>
<rect x="30" y="170" width="70" height="120" fill="#a88a5c"/><path d="M30 190Q65 150 100 190" fill="#a88a5c"/><rect x="400" y="170" width="70" height="120" fill="#a88a5c"/><path d="M400 190Q435 150 470 190" fill="#a88a5c"/>
<rect x="130" y="135" width="240" height="185" fill="#8d6f45"/>` +
      orosi(150, 145, 200, 170, 4, 0) +
      `
<rect x="0" y="320" width="500" height="80" fill="#9c845e"/><rect x="150" y="335" width="200" height="40" rx="4" fill="#1ba7a8"/><rect x="150" y="335" width="200" height="40" rx="4" fill="url(#sheen)"/><path d="M160 352h40M240 360h50" stroke="#bff" stroke-opacity=".5"/>
<g fill="#0f7c63"><circle cx="60" cy="330" r="16"/><circle cx="440" cy="330" r="16"/></g><path d="M60 346v20M440 346v20" stroke="#4a2814" stroke-width="4"/>`;
    A.p1 = s;
  }

  /* 2 name cards */
  A.n1 = `<rect width="300" height="150" fill="#0b0d22"/>` + orosi(110, 10, 80, 130, 2, 0.6);
  A.n2 = `<rect width="300" height="150" fill="#0b0d22"/><path d="M150 20L190 130H110Z" fill="#efe6d2"/><path d="M150 20L190 130H170L150 30Z" fill="#c9c0ad"/><rect x="104" y="128" width="92" height="8" rx="3" fill="#2546b0"/><path d="M118 100h64" stroke="#2546b0" stroke-width="5"/><text x="150" y="88" text-anchor="middle" fill="#7d5d27" style="font-family:var(--font-ui)" font-size="13" font-weight="700">قند اُرُسی</text>`;
  A.n3 = `<rect width="300" height="150" fill="#0b0d22"/><path d="M40 140V60Q150 -10 260 60V140" fill="none" stroke="#d8b46a" stroke-width="3"/><path d="M60 140V68Q150 8 240 68V140Z" fill="#1c2350"/><path d="M60 140V68Q150 8 240 68V140Z" fill="url(#sheen)"/><circle cx="150" cy="70" r="14" fill="#f4dea2"/><path d="M60 140L20 150M240 140L280 150" stroke="#d8b46a"/>`;

  /* 3 glass furnace + Isfahan dome */
  {
    let s = `<rect width="500" height="400" fill="#0f1433"/><path d="M300 210Q300 120 380 105Q460 120 460 210Z" fill="#1ba7a8"/><path d="M300 210Q300 120 380 105Q460 120 460 210Z" fill="url(#sheen)"/><path d="M380 105V84" stroke="#d8b46a" stroke-width="3"/><circle cx="380" cy="80" r="5" fill="#d8b46a"/><rect x="290" y="210" width="180" height="70" fill="#1ba7a8" opacity=".8"/><rect x="290" y="210" width="180" height="70" fill="none" stroke="#d8b46a"/>
<rect x="250" y="120" width="18" height="160" fill="#c8ab7c"/><circle cx="259" cy="118" r="10" fill="#1ba7a8"/>
<rect y="280" width="500" height="120" fill="#2a1a12"/>
<path d="M40 380V230Q120 150 200 230V380Z" fill="#5a2a14"/><path d="M75 380V270Q120 225 165 270V380Z" fill="#ff8a1c"/><path d="M90 380V290Q120 258 150 290V380Z" fill="#ffd24a"/>
<path d="M200 300L330 260" stroke="#8a6a4a" stroke-width="5"/><circle cx="335" cy="258" r="18" fill="#a3172f" opacity=".9"/><circle cx="330" cy="252" r="5" fill="#fff" opacity=".5"/>
<g>`;
    for (let i = 0; i < 5; i++)
      s += `<rect x="${215 + i * 48}" y="330" width="40" height="30" rx="2" fill="${GL[i]}" opacity=".9" stroke="#d8b46a"/>`;
    s += `</g>`;
    A.p3 = s;
  }

  /* 4 Qajar hall with mirror work */
  {
    let s = `<rect width="500" height="400" fill="#120f24"/>`;
    for (let i = 0; i < 140; i++) {
      const x = rnd() * 500,
        y = rnd() * 90;
      s += `<rect x="${x}" y="${y}" width="${3 + rnd() * 5}" height="${3 + rnd() * 5}" fill="#dfe7ff" opacity="${0.2 + rnd() * 0.6}" transform="rotate(45 ${x} ${y})"/>`;
    }
    s +=
      `<rect y="90" width="500" height="6" fill="#d8b46a"/>` +
      orosi(60, 105, 380, 250, 5, 0.15) +
      `<rect y="355" width="500" height="45" fill="#5a1220"/><path d="M0 365H500M0 392H500" stroke="#d8b46a" stroke-dasharray="6 6"/>`;
    A.p4 = s;
  }

  /* 5 anatomy */
  {
    let s =
      `<rect width="400" height="500" fill="#0b0d22"/>` +
      orosi(60, 40, 280, 422, 2, 0) +
      `<rect x="40" y="462" width="320" height="26" fill="url(#wood)"/><rect x="40" y="462" width="320" height="2" fill="#d8b46a"/><rect x="338" y="292" width="16" height="16" rx="3" fill="#d8b46a"/>`;
    PARTS.forEach((p, i) => {
      s += `<path class="hot" data-i="${i}" d="${p.d}"/>`;
    });
    PARTS.forEach((p, i) => {
      s += `<g class="pin"><circle cx="${p.at[0]}" cy="${p.at[1]}" r="12"/><text x="${p.at[0]}" y="${p.at[1] + 4}">${num(i + 1)}</text></g>`;
    });
    A.p5 = s;
  }

  /* 6 girih star assembly: 16 pieces fly in with progress */
  {
    let s = `<rect width="400" height="400" fill="#0b0d22"/><g id="girih">`;
    const cx = 200,
      cy = 200;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const pts = [
        [0, -40],
        [16, -80],
        [0, -120],
        [-16, -80],
      ].map(([x, y]) => [
        cx + x * Math.cos(a) - y * Math.sin(a),
        cy + x * Math.sin(a) + y * Math.cos(a),
      ]);
      s += `<polygon class="pc" data-k="${k}" points="${pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="${GL[k % GL.length]}" stroke="#d8b46a" stroke-width="3" style="--dx:${(Math.cos(a + 1.5) * 180).toFixed(0)}px;--dy:${(Math.sin(a + 1.5) * 180).toFixed(0)}px"/>`;
    }
    s += `<polygon class="pc" data-k="8" points="`;
    for (let k = 0; k < 16; k++) {
      const r = k % 2 ? 40 : 32,
        a = (k * Math.PI) / 8;
      s += `${(cx + r * Math.sin(a)).toFixed(1)},${(cy - r * Math.cos(a)).toFixed(1)} `;
    }
    s += `" fill="#e3a628" stroke="#d8b46a" stroke-width="3" style="--dx:0px;--dy:-220px"/>`;
    s += `<circle cx="${cx}" cy="${cy}" r="150" fill="none" stroke="#d8b46a" stroke-width="2" stroke-dasharray="4 8"/></g>`;
    A.p6 = s;
  }

  /* 7 colour room */
  {
    let s = `<defs><radialGradient id="rl" cx=".5" cy=".75" r=".6"><stop offset="0" stop-color="var(--rc)" stop-opacity=".7"/><stop offset="1" stop-color="var(--rc)" stop-opacity="0"/></radialGradient></defs>
<rect width="500" height="400" fill="#141128"/><rect x="170" y="100" width="160" height="170" fill="var(--rc)" opacity=".85"/>`;
    for (let r = 0; r < 5; r++)
      for (let c = 0; c < 3; c++)
        s += `<rect x="${170 + c * 53}" y="${100 + r * 34}" width="53" height="34" fill="none" stroke="#d8b46a" stroke-width="2"/><polygon points="${196 + c * 53},${102 + r * 34} ${221 + c * 53},${117 + r * 34} ${196 + c * 53},${132 + r * 34} ${171 + c * 53},${117 + r * 34}" fill="none" stroke="#d8b46a" stroke-width="1.2"/>`;
    s += `<path d="M170 100C170 60 220 45 250 40C280 45 330 60 330 100Z" fill="var(--rc)" stroke="#d8b46a" stroke-width="2"/><path d="M170 100C170 60 220 45 250 40C280 45 330 60 330 100V270H170Z" fill="none" stroke="url(#wood)" stroke-width="10"/>
<rect y="290" width="500" height="110" fill="#2a1f3a"/><polygon points="170,290 330,290 440,400 60,400" fill="url(#rl)"/>
<rect x="110" y="320" width="280" height="60" rx="4" fill="#5a1220" opacity=".8"/><rect x="120" y="328" width="260" height="44" fill="none" stroke="#d8b46a" stroke-dasharray="4 4"/>
<path d="M60 300h40v-30h-40z" fill="#3a2a1a"/><circle cx="80" cy="262" r="10" fill="#c0c0c0"/><rect x="72" y="270" width="16" height="22" fill="#b0b0b0"/>`;
    A.p7 = s;
  }

  /* 8 day: sun moves, coloured patches slide across carpet, sash lifts at afternoon, night glow */
  {
    let s =
      `<defs><linearGradient id="dsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--sky1,#0a0c1f)"/><stop offset="1" stop-color="var(--sky2,#26306a)"/></linearGradient></defs>
<rect width="600" height="500" fill="#18132c"/><path d="M120 115.6C120 66.5 228 47.6 300 40C372 47.6 480 66.5 480 115.6V310H120Z" fill="url(#dsky)"/><clipPath id="dview"><path d="M120 115.6C120 66.5 228 47.6 300 40C372 47.6 480 66.5 480 115.6V310H120Z"/></clipPath><g clip-path="url(#dview)"><circle id="sun" cx="300" cy="300" r="22" fill="#f4dea2"/></g>
<g id="dsash">` +
      orosi(120, 40, 360, 270, 3, 0) +
      `</g><rect id="dark" width="600" height="500" fill="#05060f" opacity=".5"/>
<rect y="330" width="600" height="170" fill="#3a1520"/><rect x="60" y="350" width="480" height="130" fill="#6e1a2b"/><rect x="72" y="360" width="456" height="110" fill="none" stroke="#d8b46a" stroke-dasharray="6 6"/>
<g id="patches">`;
    for (let i = 0; i < 6; i++)
      s += `<polygon points="${0},0 60,0 40,70 -20,70" fill="${GL[i]}" opacity=".55" transform="translate(${130 + i * 60} 365)"/>`;
    s += `</g><g id="glow" opacity="0"><path d="M120 115.6C120 66.5 228 47.6 300 40C372 47.6 480 66.5 480 115.6V310H120Z" fill="#ffd27a" opacity=".25"/></g>`;
    A.p8 = s;
  }

  /* 9 decline: colour drains */
  {
    rnd = rng(33);
    let s =
      `<rect width="500" height="400" fill="#0f0f14"/><g id="colorWin">` +
      orosi(40, 50, 190, 300, 2, 0) +
      `</g><g id="grayWin" opacity="0">`;
    rnd = rng(33);
    s +=
      orosi(40, 50, 190, 300, 2, 0, 1) +
      `</g>
<rect x="280" y="90" width="180" height="260" fill="#9aa3ad"/><rect x="280" y="90" width="180" height="260" fill="none" stroke="#4a4f57" stroke-width="10"/><path d="M370 90V350M280 220H460" stroke="#4a4f57" stroke-width="8"/><rect x="290" y="100" width="70" height="110" fill="#c9d2da" opacity=".6"/><rect y="350" width="500" height="50" fill="#1a1a20"/>`;
    A.p9 = s;
  }

  /* 10 today: modern tower with glowing orosi crown */
  {
    let s = `<defs><linearGradient id="tsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#060818"/><stop offset="1" stop-color="#26306a"/></linearGradient></defs><rect width="500" height="400" fill="url(#tsky)"/>
<path d="M0 300L80 240 150 270 230 210 320 260 400 225 500 260V400H0Z" fill="#1c2350"/><path d="M210 222l20-14 18 14-8 3-10-6-10 7Z" fill="#e7e9f5" opacity=".5"/>
<g fill="#0c0f26"><rect x="20" y="300" width="60" height="100"/><rect x="400" y="280" width="70" height="120"/><rect x="90" y="320" width="40" height="80"/></g>
<rect x="170" y="110" width="160" height="290" fill="#cdbb96"/><rect x="170" y="110" width="160" height="290" fill="url(#sheen)"/>`;
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 4; c++)
        s += `<rect x="${182 + c * 36}" y="${190 + r * 25}" width="26" height="15" fill="${rnd() > 0.25 ? '#ffcf6b' : '#2a2540'}"/>`;
    s +=
      `<rect x="160" y="104" width="180" height="8" fill="#e8d9b6"/>` +
      orosi(195, 20, 110, 84, 2, 0) +
      `<circle cx="250" cy="60" r="90" fill="#ffd27a" opacity=".08"/><rect x="230" y="370" width="40" height="30" fill="#ffcf6b"/>`;
    A.p10 = s;
  }
  return A;
}
