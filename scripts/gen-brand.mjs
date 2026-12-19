// Writes the logo as SVG sources for web, Tauri and Android (incl. monochrome themed icon).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const mark = readFileSync(new URL('../public/mark.svg', import.meta.url), 'utf8')
  .replace(/^<svg[^>]*>|<\/svg>\s*$/g, '').trim();
const full = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108">
<rect width="108" height="108" rx="28" fill="#0b0b0c"/>
<g transform="translate(22 22) scale(1.333333)">${mark}</g>
</svg>
`;
mkdirSync('public', { recursive: true });
mkdirSync('assets', { recursive: true });
writeFileSync('public/logo.svg', full);
writeFileSync('assets/logo.svg', full);
// Square, full-bleed variant for icon generators (Tauri / store listings).
writeFileSync('assets/logo-square.svg', full.replace('rx="28"', 'rx="0"'));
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
