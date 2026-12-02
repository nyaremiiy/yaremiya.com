// Картинка для соцмереж (Open Graph, 1200×630): фото теплиці + логотип на темному + заголовок.
// Генерується локально в Google Chrome (щоб заголовок був справжнім Montserrat) і кладеться
// в репозиторій: apps/site/public/og/home.jpg. Сервер нічого не генерує.
//
// Перегенерувати, коли зміниться заголовок або фото:
//   node apps/site/scripts/og-image.mjs           → public/og/home.jpg (головна)
//   node apps/site/scripts/og-image.mjs catalog   → public/og/catalog.jpg (каталог)
// Потрібен Google Chrome (шлях — змінна CHROME_PATH або стандартний для macOS).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, readdirSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const site = resolve(here, '..');
const require = createRequire(join(site, 'package.json'));
const sharp = require('sharp');

const VARIANTS = {
  home: { title: ['Саджанці, квіти', 'й товари для саду'], subtitle: 'Сімейне господарство · Мужиловичі, Львівщина' },
  catalog: { title: ['Рослини й усе', 'для саду'], subtitle: 'Каталог · сімейне господарство на Львівщині' },
};
const variant = process.argv[2] ?? 'home';
if (!VARIANTS[variant]) throw new Error(`Невідомий варіант «${variant}». Є: ${Object.keys(VARIANTS).join(', ')}`);
const { title: TITLE, subtitle: SUBTITLE } = VARIANTS[variant];

const chrome = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const fontsDir = dirname(require.resolve('@fontsource/montserrat/package.json')) + '/files';
const font = (subset, w) => pathToFileURL(join(fontsDir, `montserrat-${subset}-${w}-normal.woff2`)).href;
const photo = pathToFileURL(join(site, 'src/assets/images/hero-greenhouse.jpg')).href;
const logo = pathToFileURL(join(site, 'public/logo/yaremiia-logo-web-on-dark.svg')).href;

const faces = [500, 700]
  .flatMap((w) => [
    `@font-face{font-family:M;font-weight:${w};src:url(${font('cyrillic', w)}) format('woff2');unicode-range:U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116}`,
    `@font-face{font-family:M;font-weight:${w};src:url(${font('latin', w)}) format('woff2');unicode-range:U+0000-00FF,U+2000-206F}`,
  ])
  .join('');

const html = `<!doctype html><html lang="uk"><head><meta charset="utf-8"><style>
${faces}
*{margin:0;box-sizing:border-box}
html,body{width:1200px;height:630px;overflow:hidden;background:#1F2E22}
.ph{position:absolute;inset:0;background:url(${photo}) center 60%/cover}
.sh{position:absolute;inset:0;background:linear-gradient(90deg,rgba(20,28,22,.92) 0%,rgba(20,28,22,.78) 48%,rgba(20,28,22,.25) 100%)}
.c{position:absolute;left:72px;top:64px;bottom:64px;display:flex;flex-direction:column;align-items:flex-start;justify-content:space-between;font-family:M}
img{height:64px;width:auto}
h1{font-weight:700;font-size:72px;line-height:1.05;letter-spacing:-.015em;color:#F0F3EE}
p{margin-top:22px;font-weight:500;font-size:28px;color:#C9D6C1}
p b{color:#9CC27A;font-weight:500}
</style></head><body><div class="ph"></div><div class="sh"></div>
<div class="c"><img src="${logo}" alt=""><div><h1>${TITLE.join('<br>')}</h1><p><b>●</b> ${SUBTITLE}</p></div></div>
</body></html>`;

const tmp = mkdtempSync(join(tmpdir(), 'og-'));
try {
  const page = join(tmp, 'og.html');
  const png = join(tmp, 'og.png');
  writeFileSync(page, html);
  execFileSync(chrome, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--allow-file-access-from-files',
    '--force-device-scale-factor=1',
    '--window-size=1200,630',
    '--virtual-time-budget=3000',
    `--screenshot=${png}`,
    pathToFileURL(page).href,
  ], { stdio: 'ignore' });
  if (!readdirSync(tmp).includes('og.png')) throw new Error('Chrome не створив знімок');
  const outDir = join(site, 'public/og');
  mkdirSync(outDir, { recursive: true });
  await sharp(png).resize(1200, 630).jpeg({ quality: 82, mozjpeg: true }).toFile(join(outDir, `${variant}.jpg`));
  console.log(`Готово: apps/site/public/og/${variant}.jpg`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
