// Іконки сайту з паростка public/favicon.svg (форму не змінюємо, лише кладемо на фон):
//   public/favicon.ico            — 32 px (для старих браузерів і закладок)
//   public/apple-touch-icon.png   — 180 px, світлий фон (iPhone «На початковий екран»)
//   public/icons/icon-192.png, icon-512.png, icon-maskable-512.png — для site.webmanifest
// Перегенерувати після зміни favicon.svg:  node apps/site/scripts/icons.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const site = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(site, 'package.json'));
const sharp = require('sharp');
const pub = join(site, 'public');
const svg = readFileSync(join(pub, 'favicon.svg'));
const FOG = '#F0F3EE'; // «Туман» — фон сторінки

/** Паросток по центру квадрата size×size; висота паростка = size × scale. */
async function icon(size, { background = FOG, scale = 0.8 } = {}) {
  const h = Math.round(size * scale);
  const sprout = await sharp(svg, { density: 384 }).resize({ height: h }).png().toBuffer();
  const meta = await sharp(sprout).metadata();
  return sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: sprout, left: Math.round((size - meta.width) / 2), top: Math.round((size - meta.height) / 2) }])
    .png()
    .toBuffer();
}

// ICO з одним PNG усередині (підтримується всіма сучасними браузерами й Windows Vista+).
function ico(png, size) {
  const header = Buffer.alloc(6 + 16);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(1, 4); // count
  header.writeUInt8(size, 6); // width
  header.writeUInt8(size, 7); // height
  header.writeUInt8(0, 8); // palette
  header.writeUInt8(0, 9); // reserved
  header.writeUInt16LE(1, 10); // planes
  header.writeUInt16LE(32, 12); // bpp
  header.writeUInt32LE(png.length, 14); // size
  header.writeUInt32LE(22, 18); // offset
  return Buffer.concat([header, png]);
}

mkdirSync(join(pub, 'icons'), { recursive: true });
writeFileSync(join(pub, 'favicon.ico'), ico(await icon(32, { background: '#00000000', scale: 0.94 }), 32));
writeFileSync(join(pub, 'apple-touch-icon.png'), await icon(180, { scale: 0.7 }));
writeFileSync(join(pub, 'icons/icon-192.png'), await icon(192, { scale: 0.74 }));
writeFileSync(join(pub, 'icons/icon-512.png'), await icon(512, { scale: 0.74 }));
// maskable: важливе — у центральних 80 % (безпечна зона)
writeFileSync(join(pub, 'icons/icon-maskable-512.png'), await icon(512, { scale: 0.56 }));
console.log('Готово: favicon.ico, apple-touch-icon.png, icons/*.png');
