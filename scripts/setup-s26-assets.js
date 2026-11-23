const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const vidSrc = path.resolve(__dirname, '../test_hero.mp4');

const dirs = [
  path.resolve(__dirname, '../public/generated'),
  path.resolve(__dirname, '../public/generated/videos'),
  path.resolve(__dirname, '../public/generated/stills'),
  path.resolve(__dirname, '../public/generated/frames'),
];

dirs.forEach((d) => {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
});

// Copy videos
const videoTargets = [
  path.resolve(__dirname, '../public/generated/videos/samsung_s26_desktop_gop8.mp4'),
  path.resolve(__dirname, '../public/generated/videos/samsung_s26_mobile_gop4.mp4'),
  path.resolve(__dirname, '../public/generated/samsung_s26_desktop_gop8.mp4'),
  path.resolve(__dirname, '../public/generated/samsung_s26_mobile_gop4.mp4'),
];

videoTargets.forEach((dest) => {
  fs.copyFileSync(vidSrc, dest);
  console.log('Copied video to', dest, fs.statSync(dest).size);
});

async function makePoster(title, subtitle, badge, accent, filename) {
  const svg = `
  <svg width="1920" height="1080" viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#080a0f"/>
        <stop offset="50%" stop-color="#0e131f"/>
        <stop offset="100%" stop-color="#040507"/>
      </linearGradient>
      <radialGradient id="glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.25"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="titanium" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="30%" stop-color="#e2e8f0"/>
        <stop offset="70%" stop-color="#94a3b8"/>
        <stop offset="100%" stop-color="#64748b"/>
      </linearGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    <circle cx="960" cy="540" r="550" fill="url(#glow)"/>
    
    <!-- Phone outline silhouette representation -->
    <rect x="710" y="160" width="500" height="760" rx="54" fill="#121620" stroke="#2a3346" stroke-width="4"/>
    <rect x="725" y="175" width="470" height="730" rx="44" fill="#07090e" stroke="#1e2535" stroke-width="2"/>
    
    <!-- Camera module island -->
    <rect x="755" y="205" width="130" height="280" rx="32" fill="#161b26" stroke="#2e384c" stroke-width="2"/>
    <circle cx="820" cy="255" r="32" fill="#0c0f17" stroke="${accent}" stroke-width="3"/>
    <circle cx="820" cy="335" r="32" fill="#0c0f17" stroke="${accent}" stroke-width="3"/>
    <circle cx="820" cy="415" r="26" fill="#0c0f17" stroke="#3b4861" stroke-width="2"/>
    
    <!-- Inner Lens Reflection -->
    <circle cx="820" cy="255" r="14" fill="${accent}" opacity="0.5"/>
    <circle cx="820" cy="335" r="14" fill="${accent}" opacity="0.5"/>

    <!-- Badge -->
    <rect x="800" y="580" width="320" height="38" rx="19" fill="${accent}" fill-opacity="0.15" stroke="${accent}" stroke-opacity="0.5" stroke-width="1.5"/>
    <text x="960" y="604" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="bold" fill="${accent}" text-anchor="middle" letter-spacing="1.5">${badge.toUpperCase()}</text>

    <!-- Title -->
    <text x="960" y="680" font-family="system-ui, -apple-system, sans-serif" font-size="52" font-weight="800" fill="url(#titanium)" text-anchor="middle" letter-spacing="-1">${title}</text>
    
    <!-- Subtitle -->
    <text x="960" y="725" font-family="system-ui, -apple-system, sans-serif" font-size="20" font-weight="400" fill="#94a3b8" text-anchor="middle">${subtitle}</text>
    
    <!-- Branding Footer -->
    <text x="960" y="1010" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="500" fill="#475569" text-anchor="middle" letter-spacing="2">SAMSUNG GALAXY S26 ULTRA • 60 FPS SPATIAL SCROLL EXPERIENCE</text>
  </svg>
  `;

  const buf = Buffer.from(svg);
  const out1 = path.resolve(__dirname, '../public/generated/stills', filename);
  const out2 = path.resolve(__dirname, '../public/generated', filename);
  await sharp(buf).png({ compressionLevel: 8 }).toFile(out1);
  await sharp(buf).png({ compressionLevel: 8 }).toFile(out2);
  console.log('Saved poster:', out1, 'and', out2);
}

async function run() {
  await makePoster(
    'Galaxy S26 Ultra',
    'Perfeição Esculpida em Titânio Aeroespacial Grau 5',
    'Titanium Armor Core',
    '#0071e3',
    'samsung_s26_scene1_start.png'
  );
  await makePoster(
    'Matriz Óptica 200MP',
    'Lentes de Safira com Zoom Periscópio 100x &amp; OIS Duplo',
    'Quad-Optics Matrix',
    '#a855f7',
    'samsung_s26_scene1_mid.png'
  );
  await makePoster(
    'Snapdragon 8 Elite',
    'Desempenho Sem Limites • Arquitetura 3nm for Galaxy',
    'Generative Intelligence',
    '#10b981',
    'samsung_s26_scene1_end.png'
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
