import ZAI from 'z-ai-web-dev-sdk';
import fs from 'fs';
import path from 'path';

/**
 * TicketHive brand asset generator
 * Generates the full brand image + logo suite into public/brand/
 */
const OUT_DIR = path.join(process.cwd(), 'public', 'brand');

type Asset = { file: string; size: string; prompt: string };

const ASSETS: Asset[] = [
  // ---------- LOGO SYSTEM ----------
  {
    file: 'logo-mark-gold.png',
    size: '1024x1024',
    prompt:
      'Premium flat vector logo mark for an event ticketing brand: a single bold hexagon shaped like an admission ticket with perforated notches on left and right edges, three small honeycomb hexagon cells cut out inside the ticket, warm gradient from honey gold to ember orange, centered on deep matte charcoal-brown background, minimal geometric design, crisp sharp edges, no text, no letters, no words, high quality',
  },
  {
    file: 'logo-mark-cream.png',
    size: '1024x1024',
    prompt:
      'Premium flat vector logo mark for an event ticketing brand: a single bold hexagon shaped like an admission ticket with perforated notches on left and right edges, three small honeycomb hexagon cells cut out inside, warm honey gold and deep charcoal-brown flat colors, centered on soft ivory cream background, minimal geometric design, crisp edges, no text, no letters, no words, high quality',
  },
  {
    file: 'app-icon.png',
    size: '1024x1024',
    prompt:
      'Mobile app icon design, rounded square with deep charcoal-brown background, centered glowing golden hexagonal admission ticket symbol with small honeycomb cells inside, warm amber gold gradient, flat modern vector style, premium feel, subtle inner glow, no text, no letters, high quality',
  },
  {
    file: 'emblem-3d.png',
    size: '1024x1024',
    prompt:
      '3D luxury emblem render, glossy metallic golden hexagon shaped like an admission ticket with embossed honeycomb pattern, floating above dark charcoal surface with soft golden rim light, dramatic studio lighting, premium brand mark for an African live events company, no text, no letters, high quality',
  },
  {
    file: 'logo-lockup-ai.png',
    size: '1344x768',
    prompt:
      'Horizontal logo lockup for a brand named TicketHive: golden hexagonal ticket icon with honeycomb cells on the left side, bold modern geometric sans-serif wordmark reading "TicketHive" in warm ivory letters, on deep charcoal-brown background, flat vector, premium minimal branding, perfectly spelled text, high quality',
  },

  // ---------- BRAND IMAGERY ----------
  {
    file: 'pattern-hex.png',
    size: '1344x768',
    prompt:
      'Seamless elegant geometric pattern of hexagon honeycomb tiles in warm honey gold, terracotta orange, sand beige and ivory tones, inspired by African wax print textile motifs, flat vector design, subtle and sophisticated, high quality',
  },
  {
    file: 'hero-festival.png',
    size: '1344x768',
    prompt:
      'Electric atmosphere at a massive outdoor African music festival at golden hour, diverse joyful crowd with raised hands, warm amber confetti floating in the air, distant stage with warm lights, cinematic wide shot, warm golden tones only, photorealistic, high quality',
  },
  {
    file: 'cat-music.png',
    size: '1344x768',
    prompt:
      'Afrobeats concert in Lagos Nigeria, energetic singer performing on stage with microphone, packed euphoric crowd holding phone lights, dramatic warm amber and orange stage lighting, photorealistic, cinematic, high quality',
  },
  {
    file: 'cat-sports.png',
    size: '1344x768',
    prompt:
      'Packed African football stadium at dusk, fans celebrating with national flags, vibrant warm floodlights glowing over green pitch, joyful festive energy, photorealistic, cinematic wide shot, high quality',
  },
  {
    file: 'cat-arts.png',
    size: '1344x768',
    prompt:
      'Elegant contemporary African dance theater performance, performers in vibrant terracotta and gold costumes mid-motion, dramatic warm spotlight on dark stage, rich warm colors, expressive movement, photorealistic, high quality',
  },
  {
    file: 'cat-festivals.png',
    size: '1344x768',
    prompt:
      'Vibrant African night street food festival, warm string lights overhead, colorful market stalls with grilled food, joyful people sharing meals, golden warm ambiance, photorealistic, high quality',
  },
];

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const zai = await ZAI.create();
  const results: string[] = [];

  for (const asset of ASSETS) {
    const outPath = path.join(OUT_DIR, asset.file);
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 10000) {
      console.log(`SKIP (exists): ${asset.file}`);
      results.push(`SKIP ${asset.file}`);
      continue;
    }

    let done = false;
    for (let attempt = 1; attempt <= 3 && !done; attempt++) {
      try {
        const res = await zai.images.generations.create({
          prompt: asset.prompt,
          size: asset.size,
        });
        const b64 = res?.data?.[0]?.base64;
        if (!b64) throw new Error('empty image payload');
        const buf = Buffer.from(b64, 'base64');
        if (buf.length < 10000) throw new Error('suspiciously small file');
        fs.writeFileSync(outPath, buf);
        console.log(`OK: ${asset.file} (${Math.round(buf.length / 1024)} KB)`);
        results.push(`OK ${asset.file}`);
        done = true;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`RETRY ${attempt} ${asset.file}: ${msg}`);
        await new Promise((r) => setTimeout(r, 2000 * attempt));
      }
    }
    if (!done) {
      console.error(`FAILED: ${asset.file}`);
      results.push(`FAILED ${asset.file}`);
    }
  }

  console.log('==== SUMMARY ====');
  results.forEach((r) => console.log(r));
}

main().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
