// Writes the logo as SVG sources for web, Tauri and Android (incl. monochrome themed icon).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const mark = readFileSync(new URL('../public/mark.svg', import.meta.url), 'utf8')
  .replace(/^<svg[^>]*>|<\/svg>\s*$/g, '').trim();
const body = `<defs><linearGradient id="sonara-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b1c22"/><stop offset="1" stop-color="#09090c"/></linearGradient></defs>
<rect width="108" height="108" rx="28" fill="url(#sonara-bg)"/>
<rect x="0.75" y="0.75" width="106.5" height="106.5" rx="27.25" fill="none" stroke="#ffffff" stroke-opacity="0.1" stroke-width="1.5"/>
<g transform="translate(20 20) scale(1.416667)">${mark}</g>`;
const full = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108">
${body}
</svg>
`;
const square = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108">
<defs><linearGradient id="sonara-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b1c22"/><stop offset="1" stop-color="#09090c"/></linearGradient></defs>
<rect width="108" height="108" rx="0" fill="url(#sonara-bg)"/>
<g transform="translate(20 20) scale(1.416667)">${mark}</g>
</svg>
`;
mkdirSync('public', { recursive: true });
mkdirSync('assets', { recursive: true });
writeFileSync('public/logo.svg', full);
writeFileSync('assets/logo.svg', full);
// Square, full-bleed variant for icon generators (Tauri / store listings).
writeFileSync('assets/logo-square.svg', square);
writeFileSync(
  'public/manifest.webmanifest',
  JSON.stringify(
    {
      name: 'Sonara',
      short_name: 'Sonara',
      display: 'standalone',
      background_color: '#000000',
      theme_color: '#050505',
      icons: [{ src: '/logo.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
    },
    null,
    2,
  ),
);
console.log('brand assets written');
