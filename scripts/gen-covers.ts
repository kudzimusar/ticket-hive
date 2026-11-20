/**
 * TicketHive — Track A seed event cover art generator.
 *
 * Generates brand-consistent SVG covers (1344x768) for the eight ZW + ZA
 * seed events. Art is abstract + atmospheric (no baked text — titles render
 * as HTML overlays in the PWA for low-data mode, master plan view 12).
 *
 * Brand system: Hive Black #221A12 · Gold #F6C453 · Orange #E8821E · Ivory #FAF5EC
 */
import { writeFileSync, mkdirSync } from "node:fs";

const W = 1344;
const H = 768;

type Palette = {
  bgTop: string;
  bgBottom: string;
  glow: string;
  accent: string;
  accent2: string;
};

function hex(cx: number, cy: number, r: number, fill: string, opacity = 1, rot = 0) {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30 + rot);
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return `<polygon points="${pts.join(" ")}" fill="${fill}" opacity="${opacity}"/>`;
}

function honeycomb(p: Palette, count = 26, seed = 7) {
  // deterministic pseudo-random honeycomb drift
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let out = "";
  for (let i = 0; i < count; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 14 + rand() * 64;
    const o = 0.03 + rand() * 0.09;
    out += hex(x, y, r, p.accent, o);
  }
  return out;
}

function grain(seed = 11, count = 120) {
  let s = seed;
  const rand = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  let out = "";
  for (let i = 0; i < count; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = rand() * 1.8;
    out += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r.toFixed(2)}" fill="#FAF5EC" opacity="${(0.02 + rand() * 0.05).toFixed(3)}"/>`;
  }
  return out;
}

function base(p: Palette, extra = "") {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${p.bgTop}"/>
      <stop offset="1" stop-color="${p.bgBottom}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.42" r="0.75">
      <stop offset="0" stop-color="${p.glow}" stop-opacity="0.55"/>
      <stop offset="0.55" stop-color="${p.glow}" stop-opacity="0.16"/>
      <stop offset="1" stop-color="${p.glow}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.55"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  ${extra}
  ${honeycomb(p)}
  ${grain()}
  <rect y="${H - 220}" width="${W}" height="220" fill="url(#floor)"/>
</svg>`;
}

/* ---------- scene builders ---------- */

// 1. Gospel — radiant praise arcs above a stage
function gospel(): string {
  const p: Palette = { bgTop: "#241335", bgBottom: "#120A1D", glow: "#8E5BE8", accent: "#F6C453", accent2: "#E8821E" };
  let arcs = "";
  for (let i = 0; i < 9; i++) {
    const r = 90 + i * 62;
    const o = 0.30 - i * 0.028;
    arcs += `<circle cx="${W / 2}" cy="${H * 0.52}" r="${r}" fill="none" stroke="#F6C453" stroke-width="${(3.2 - i * 0.26).toFixed(2)}" opacity="${o.toFixed(3)}"/>`;
  }
  const hands = `<g opacity="0.92">
    <path d="M560 768 C560 640 596 560 610 470 C616 432 585 420 576 456 C566 498 552 552 540 600" fill="none" stroke="#0E0814" stroke-width="26" stroke-linecap="round"/>
    <path d="M784 768 C784 640 748 560 734 470 C728 432 759 420 768 456 C778 498 792 552 804 600" fill="none" stroke="#0E0814" stroke-width="26" stroke-linecap="round"/>
    <rect x="470" y="700" width="404" height="70" rx="34" fill="#0E0814" opacity="0.9"/>
  </g>`;
  const stageLight = `<path d="M${W / 2 - 26} 0 L${W / 2 + 26} 0 L${W / 2 + 300} 520 L${W / 2 - 300} 520 Z" fill="#F6C453" opacity="0.07"/>`;
  return base(p, stageLight + arcs + hands);
}

// 2. Comedy — amber spotlight on a mic
function comedy(p2: Palette | null): string {
  const p: Palette = p2 ?? { bgTop: "#221208", bgBottom: "#0F0904", glow: "#E8821E", accent: "#F6C453", accent2: "#E8821E" };
  const spot = `<path d="M560 0 L784 0 L1020 620 L324 620 Z" fill="#F6C453" opacity="0.10"/>
    <ellipse cx="672" cy="620" rx="350" ry="52" fill="#F6C453" opacity="0.08"/>`;
  const mic = `<g>
    <circle cx="672" cy="380" r="86" fill="#0C0803"/>
    <circle cx="672" cy="380" r="86" fill="none" stroke="#F6C453" stroke-width="5"/>
    <circle cx="672" cy="380" r="60" fill="none" stroke="#F6C453" stroke-width="2.5" opacity="0.65"/>
    <rect x="660" y="466" width="24" height="150" rx="10" fill="#0C0803" stroke="#F6C453" stroke-width="4"/>
    <path d="M600 540 C640 590 704 590 744 540 L744 616 L600 616 Z" fill="#0C0803" stroke="#F6C453" stroke-width="4"/>
    <path d="M614 384 q14 44 58 44 q44 0 58 -44" fill="none" stroke="#F6C453" stroke-width="5"/>
  </g>`;
  const bricks = (() => {
    let out = "";
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 12; col++) {
        const x = col * 116 + (row % 2 ? 58 : 0) - 20;
        const y = 60 + row * 52;
        out += `<rect x="${x}" y="${y}" width="108" height="44" rx="6" fill="#3A2408" opacity="0.32"/>`;
      }
    }
    return out;
  })();
  return base(p, bricks + spot + mic);
}

// 3. Jacaranda festival — purple canopies over sunset stage
function jacaranda(): string {
  const p: Palette = { bgTop: "#3A2153", bgBottom: "#16092B", glow: "#B47CE8", accent: "#F6C453", accent2: "#E8821E" };
  const sun = `<circle cx="672" cy="470" r="150" fill="#F6C453" opacity="0.28"/>
    <circle cx="672" cy="470" r="96" fill="#F6C453" opacity="0.42"/>`;
  const bands = [0.0, 0.1, 0.2, 0.32].map((o, i) => `<rect x="0" y="${430 + i * 34}" width="${W}" height="16" fill="#E8821E" opacity="${(0.16 - i * 0.03).toFixed(2)}"/>`).join("");
  const canopy = (() => {
    let out = "";
    const tree = (tx: number, ty: number, s: number) => {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        out += hex(tx + Math.cos(a) * 66 * s, ty + Math.sin(a) * 60 * s, 34 * s, "#8E5BE8", 0.5);
      }
      out += hex(tx, ty, 44 * s, "#B47CE8", 0.65);
      out += `<rect x="${tx - 9 * s}" y="${ty + 40 * s}" width="${18 * s}" height="${150 * s}" rx="8" fill="#120A1D" opacity="0.9"/>`;
    };
    tree(180, 150, 1.35);
    tree(1170, 130, 1.5);
    tree(90, 430, 1.0);
    tree(1255, 460, 1.05);
    return out;
  })();
  const stage = `<rect x="470" y="560" width="404" height="12" rx="6" fill="#F6C453" opacity="0.8"/>
    <path d="M470 572 L502 660 L842 660 L874 572 Z" fill="#120A1D" opacity="0.92"/>
    <rect x="500" y="596" width="344" height="10" fill="#E8821E" opacity="0.7"/>`;
  const crowd = (() => {
    let out = "";
    for (let i = 0; i < 22; i++) {
      const x = 60 + i * 58 + ((i * 37) % 21);
      const h = 46 + ((i * 53) % 30);
      out += `<circle cx="${x}" cy="${700 - h - 14}" r="13" fill="#0E0814" opacity="0.85"/><rect x="${x - 15}" y="${700 - h}" width="30" height="${h}" rx="13" fill="#0E0814" opacity="0.85"/>`;
    }
    return out;
  })();
  return base(p, sun + bands + canopy + stage + crowd);
}

// 4. Amapiano — neon street party + skyline
function amapiano(): string {
  const p: Palette = { bgTop: "#1B1035", bgBottom: "#0B0618", glow: "#7C4DFF", accent: "#F6C453", accent2: "#E8821E" };
  const skyline = (() => {
    let out = "";
    let x = 0;
    let i = 0;
    while (x < W) {
      const w = 60 + ((i * 97) % 110);
      const h = 120 + ((i * 173) % 260);
      out += `<rect x="${x}" y="${460 - h}" width="${w}" height="${h}" fill="#0B0618" opacity="0.9"/>`;
      for (let wy = 0; wy < Math.floor(h / 44); wy++) {
        out += `<rect x="${x + 14}" y="${460 - h + 18 + wy * 44}" width="10" height="16" fill="#F6C453" opacity="${(0.25 + ((i + wy) % 3) * 0.18).toFixed(2)}"/>`;
      }
      x += w + 18;
      i++;
    }
    return out;
  })();
  const dj = `<g>
    <rect x="470" y="560" width="404" height="120" rx="16" fill="#160C2E" stroke="#7C4DFF" stroke-width="4"/>
    <circle cx="560" cy="620" r="40" fill="#0B0618" stroke="#F6C453" stroke-width="5"/>
    <circle cx="560" cy="620" r="10" fill="#F6C453"/>
    <circle cx="784" cy="620" r="40" fill="#0B0618" stroke="#F6C453" stroke-width="5"/>
    <circle cx="784" cy="620" r="10" fill="#F6C453"/>
    <rect x="640" y="590" width="64" height="60" rx="8" fill="#E8821E" opacity="0.85"/>
  </g>`;
  const eq = (() => {
    let out = "";
    for (let i = 0; i < 24; i++) {
      const x = 40 + i * 54;
      const h = 30 + ((i * 71) % 130);
      out += `<rect x="${x}" y="${540 - h}" width="18" height="${h}" rx="9" fill="${i % 2 ? "#7C4DFF" : "#F6C453"}" opacity="0.33"/>`;
    }
    return out;
  })();
  const neon = `<rect x="60" y="70" width="420" height="86" rx="43" fill="none" stroke="#F6C453" stroke-width="6" opacity="0.85"/>`;
  return base(p, skyline + eq + dj + neon);
}

// 5. Jazz — sax under one amber light
function jazz(): string {
  const p: Palette = { bgTop: "#1E120A", bgBottom: "#0C0704", glow: "#E8A54D", accent: "#F6C453", accent2: "#E8821E" };
  const spot = `<ellipse cx="672" cy="300" rx="330" ry="360" fill="#E8A54D" opacity="0.10"/>`;
  const sax = `<g transform="translate(560 210) scale(1.35)">
    <path d="M30 20 C120 10 150 60 140 130 C132 190 80 200 60 250 C48 282 60 320 96 322 C130 324 150 300 150 268"
      fill="none" stroke="#C98A2E" stroke-width="26" stroke-linecap="round"/>
    <path d="M30 20 C120 10 150 60 140 130 C132 190 80 200 60 250 C48 282 60 320 96 322 C130 324 150 300 150 268"
      fill="none" stroke="#F6C453" stroke-width="12" stroke-linecap="round" opacity="0.75"/>
    <circle cx="52" cy="268" r="15" fill="#F6C453"/><circle cx="86" cy="238" r="15" fill="#F6C453"/>
    <circle cx="108" cy="196" r="15" fill="#F6C453"/><circle cx="116" cy="150" r="15" fill="#F6C453"/>
    <rect x="16" y="2" width="42" height="18" rx="9" fill="#C98A2E"/>
  </g>`;
  const smoke = [/* wisp circles */]
    .map((_, i) => `<circle cx="${560 + i * 88}" cy="${520 + ((i * 61) % 60)}" r="${28 + (i % 4) * 12}" fill="#FAF5EC" opacity="${(0.024 + (i % 3) * 0.012).toFixed(3)}"/>`)
    .join("");
  const curtains = `<path d="M0 0 L360 0 C300 220 320 480 260 768 L0 768 Z" fill="#120A04" opacity="0.9"/>
    <path d="${W} 0 L${W - 360} 0 C${W - 300} 220 ${W - 320} 480 ${W - 260} 768 L${W} 768 Z" fill="#120A04" opacity="0.9"/>`;
  return base(p, curtains + spot + smoke + sax);
}

// 6. Daisies — golden hour main stage + Table Mountain
function daisies(): string {
  const p: Palette = { bgTop: "#4A2E14", bgBottom: "#1A0F06", glow: "#F6C453", accent: "#FAF5EC", accent2: "#E8821E" };
  const sun = `<circle cx="380" cy="330" r="120" fill="#F6C453" opacity="0.35"/><circle cx="380" cy="330" r="70" fill="#F6C453" opacity="0.5"/>`;
  const mountain = `<path d="M60 430 L340 250 L430 320 L560 210 L900 430 Z" fill="#120A04" opacity="0.85"/>`;
  const daisy = (cx: number, cy: number, s: number, o: number) => {
    let petals = "";
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      petals += `<ellipse cx="${(cx + Math.cos(a) * 34 * s).toFixed(0)}" cy="${(cy + Math.sin(a) * 34 * s).toFixed(0)}" rx="${16 * s}" ry="${9 * s}" fill="#FAF5EC" opacity="${o}" transform="rotate(${(a * 180) / Math.PI} ${(cx + Math.cos(a) * 34 * s).toFixed(0)} ${(cy + Math.sin(a) * 34 * s).toFixed(0)})"/>`;
    }
    return petals + `<circle cx="${cx}" cy="${cy}" r="${13 * s}" fill="#E8821E" opacity="${o + 0.1}"/>`;
  };
  const flowers = daisy(150, 560, 1.3, 0.85) + daisy(1210, 520, 1.1, 0.8) + daisy(1050, 640, 0.9, 0.7) + daisy(280, 660, 1.0, 0.75);
  const stage = `<rect x="420" y="500" width="504" height="16" rx="8" fill="#F6C453" opacity="0.85"/>
    <path d="M420 516 L470 640 L874 640 L924 516 Z" fill="#1A0F06" opacity="0.95"/>
    <rect x="452" y="540" width="440" height="12" fill="#E8821E" opacity="0.75"/>
    <rect x="452" y="562" width="440" height="8" fill="#E8821E" opacity="0.5"/>`;
  const crowd = (() => {
    let out = "";
    for (let i = 0; i < 26; i++) {
      const x = 30 + i * 50 + ((i * 31) % 23);
      const h = 40 + ((i * 67) % 36);
      out += `<circle cx="${x}" cy="${712 - h - 12}" r="11" fill="#0E0803" opacity="0.9"/><rect x="${x - 13}" y="${712 - h}" width="26" height="${h}" rx="12" fill="#0E0803" opacity="0.9"/>`;
      if (i % 4 === 0) out += `<path d="M${x + 8} ${712 - h - 16} l30 -44 l10 6 l-30 44 Z" fill="#E8821E" opacity="0.8"/>`;
    }
    return out;
  })();
  return base(p, sun + mountain + flowers + stage + crowd);
}

// 7. Afrobeat — drums + brass energy
function afrobeat(): string {
  const p: Palette = { bgTop: "#33170A", bgBottom: "#140A04", glow: "#E8821E", accent: "#F6C453", accent2: "#FAF5EC" };
  const waves = (() => {
    let out = "";
    for (let i = 0; i < 5; i++) {
      out += `<circle cx="672" cy="430" r="${140 + i * 95}" fill="none" stroke="#F6C453" stroke-width="3" opacity="${(0.28 - i * 0.045).toFixed(2)}"/>`;
    }
    return out;
  })();
  const drum = `<g transform="translate(672 430)">
    <ellipse cx="0" cy="-64" rx="120" ry="34" fill="#8A4A12"/>
    <ellipse cx="0" cy="-64" rx="120" ry="34" fill="none" stroke="#F6C453" stroke-width="6"/>
    <path d="M-120 -64 L-120 40 A120 34 0 0 0 120 40 L120 -64" fill="#B4611A"/>
    <path d="M-120 -64 L-120 40 A120 34 0 0 0 120 40 L120 -64" fill="none" stroke="#F6C453" stroke-width="5"/>
    <path d="M-104 -58 L-116 30 M104 -58 L116 30 M-52 -62 L-56 34 M52 -62 L56 34 M0 -64 L0 36" stroke="#F6C453" stroke-width="4" opacity="0.8"/>
    <rect x="-40" y="120" width="80" height="180" rx="18" fill="#8A4A12"/>
    <ellipse cx="0" cy="120" rx="40" ry="14" fill="#B4611A" stroke="#F6C453" stroke-width="4"/>
  </g>`;
  const brass = `<g opacity="0.9">
    <path d="M220 620 C260 560 340 560 380 620 L440 700 L200 700 Z" fill="#F6C453" opacity="0.25"/>
    <circle cx="1060" cy="600" r="34" fill="none" stroke="#F6C453" stroke-width="7"/>
    <path d="M1060 634 L1060 700 M1026 600 L980 560 M1094 600 L1140 560" stroke="#F6C453" stroke-width="7" stroke-linecap="round"/>
  </g>`;
  return base(p, waves + drum + brass);
}

// 8. Soweto comedy — neon sign maroon room
function soweto(): string {
  const p: Palette = { bgTop: "#2A0A12", bgBottom: "#12040A", glow: "#E8505A", accent: "#F6C453", accent2: "#E8821E" };
  const curtain = `<rect x="0" y="0" width="${W}" height="360" fill="#3A0A16" opacity="0.85"/>` +
    Array.from({ length: 16 }, (_, i) => `<path d="M${i * 84} 0 q42 190 84 0 Z" fill="#2A0610" opacity="0.9"/>`).join("");
  const neon = `<g>
    <rect x="452" y="150" width="440" height="130" rx="26" fill="none" stroke="#F6C453" stroke-width="7"/>
    <rect x="452" y="150" width="440" height="130" rx="26" fill="#F6C453" opacity="0.07"/>
    <circle cx="672" cy="360" r="8" fill="#F6C453"/>
    <rect x="664" y="360" width="16" height="170" fill="#F6C453" opacity="0.85"/>
    <path d="M600 530 C640 585 704 585 744 530 L744 610 L600 610 Z" fill="#12040A" stroke="#F6C453" stroke-width="5"/>
    <circle cx="672" cy="330" r="34" fill="#12040A" stroke="#F6C453" stroke-width="5"/>
  </g>`;
  const glowPad = `<ellipse cx="672" cy="640" rx="360" ry="60" fill="#E8505A" opacity="0.12"/>`;
  return base(p, curtain + glowPad + neon);
}

/* ---------- emit ---------- */

const covers: Record<string, () => string> = {
  "harare-praise-night": gospel,
  "bulawayo-comedy-sessions": () => comedy(null),
  "jacaranda-music-festival": jacaranda,
  "amapiano-heights-joburg": amapiano,
  "cape-town-jazz-collective": jazz,
  "daisies-countdown-festival": daisies,
  "harare-afrobeat-nights": afrobeat,
  "soweto-comedy-nights": soweto,
};

const outDir = "public/events";
mkdirSync(outDir, { recursive: true });
for (const [slug, build] of Object.entries(covers)) {
  const svg = build();
  writeFileSync(`${outDir}/${slug}.svg`, svg);
  console.log(`✓ ${slug}.svg (${(svg.length / 1024).toFixed(1)} KB)`);
}
console.log("DONE");
