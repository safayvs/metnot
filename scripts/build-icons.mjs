// Regenerates the logo SVG and every PNG icon from one definition: node scripts/build-icons.mjs
// Uses `sharp`, which is installed as a wrangler dependency (not a project dependency of its own).
import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';

const out = new URL('../web/', import.meta.url);
const MARK = `<path d="M136 350V160L256 290 376 160V350" fill="none" stroke="url(#m)" stroke-width="42" stroke-linecap="round" stroke-linejoin="round"/><circle cx="256" cy="178" r="21" fill="#34c77b"/>`;
const defs = `<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#13315f"/><stop offset="1" stop-color="#08142a"/></linearGradient>
<linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fd0f7"/><stop offset="1" stop-color="#2f7fd1"/></linearGradient></defs>`;
// "any": rounded tile with transparent corners. "full": square, edge to edge, for maskable and apple-touch (the OS applies the shape).
const svg = (full) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}<rect width="512" height="512" ${full ? '' : 'rx="112"'} fill="url(#bg)"/>${full ? '' : '<rect x="3" y="3" width="506" height="506" rx="109" fill="none" stroke="#4ea8de" stroke-opacity=".28" stroke-width="6"/>'}${MARK}</svg>`;

const png = (s, size, file) => sharp(Buffer.from(s), { density: 384 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer().then((b) => writeFile(new URL(file, out), b));
await writeFile(new URL('icon.svg', out), svg(false));
await Promise.all([
  png(svg(false), 192, 'icon-192.png'), png(svg(false), 512, 'icon-512.png'),
  png(svg(true), 512, 'icon-maskable-512.png'), png(svg(true), 180, 'apple-touch-icon.png'),
  png(svg(false), 32, 'favicon-32.png'),
]);
console.log('icons written');
