// @ts-check
import { existsSync } from 'node:fs';
import { cp, readFile, readdir, writeFile } from 'node:fs/promises';
import { brotliCompressSync, gzipSync, constants as zlib } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Один файл .env у корені монорепо (DATABASE_URL, UPLOADS_DIR) — рослини беруться з бази.
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const rootEnv = path.join(repoRoot, '.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const uploadsDir = () => path.resolve(process.env.UPLOADS_DIR?.trim() || path.join(repoRoot, 'uploads'));
const MEDIA_FILE = /^\/media\/(plants\/\d+\/[a-z0-9]+-(?:1600|800|400)\.webp)$/;

/**
 * Фото рослин (завантажені в CRM, лежать у UPLOADS_DIR):
 * - під час `astro dev` — віддаються за адресою /media/...;
 * - під час збирання — копіюються в dist/media/, тож готовий сайт самодостатній.
 */
function plantMedia() {
  return {
    name: 'yaremiya-plant-media',
    hooks: {
      /** @param {{ server: import('vite').ViteDevServer }} options */
      'astro:server:setup': ({ server }) => {
        server.middlewares.use(async (req, res, next) => {
          const match = MEDIA_FILE.exec((req.url ?? '').split('?')[0]);
          if (!match) return next();
          try {
            const body = await readFile(path.join(uploadsDir(), match[1]));
            res.setHeader('Content-Type', 'image/webp');
            res.end(body);
          } catch {
            res.statusCode = 404;
            res.end('Not found');
          }
        });
      },
      /** @param {{ dir: URL }} options */
      'astro:build:done': async ({ dir }) => {
        const from = path.join(uploadsDir(), 'plants');
        if (existsSync(from)) await cp(from, fileURLToPath(new URL('media/plants/', dir)), { recursive: true });
      },
    },
  };
}

/**
 * Сторінки з `<meta name="robots" content="noindex…">` (порожні категорії каталогу) —
 * прибрати з sitemap. Працює після @astrojs/sitemap (тому стоїть після неї в integrations).
 */
function sitemapNoindex() {
  return {
    name: 'yaremiya-sitemap-noindex',
    hooks: {
      /** @param {{ dir: URL, pages: { pathname: string }[] }} options */
      'astro:build:done': async ({ dir, pages }) => {
        const root = fileURLToPath(dir);
        const hidden = [];
        for (const { pathname } of pages) {
          const clean = pathname.replace(/\/$/, '');
          const file = path.join(root, clean ? `${clean}.html` : 'index.html');
          if (!existsSync(file)) continue;
          if (/<meta name="robots" content="noindex/.test(await readFile(file, 'utf8'))) hidden.push(`/${clean}`);
        }
        if (!hidden.length) return;
        for (const name of await readdir(root)) {
          if (!/^sitemap-\d+\.xml$/.test(name)) continue;
          const file = path.join(root, name);
          let xml = await readFile(file, 'utf8');
          for (const p of hidden) {
            const loc = new URL(p, 'https://yaremiya.com').href.replace(/\/$/, p === '/' ? '/' : '');
            xml = xml.replace(new RegExp(`<url><loc>${loc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</loc>.*?</url>`, 'g'), '');
          }
          await writeFile(file, xml);
        }
        console.log(`[sitemap] без noindex-сторінок: ${hidden.join(', ')}`);
      },
    },
  };
}

/**
 * Стиснені копії текстових файлів (.br і .gz поруч з оригіналом) — після збирання.
 * Caddy (file_server precompressed) і nginx (gzip_static / brotli_static) віддають їх готовими:
 * Brotli без модулів на сервері й без витрат процесора на кожен запит.
 */
function precompress() {
  const TEXT = /\.(html|css|js|mjs|svg|json|xml|txt|webmanifest|ico)$/;
  /** @param {string} dir */
  async function* walk(dir) {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) yield* walk(p);
      else yield p;
    }
  }
  return {
    name: 'yaremiya-precompress',
    hooks: {
      /** @param {{ dir: URL }} options */
      'astro:build:done': async ({ dir }) => {
        let n = 0;
        for await (const file of walk(fileURLToPath(dir))) {
          if (!TEXT.test(file)) continue;
          const body = await readFile(file);
          if (body.length < 1024) continue; // дрібні файли стискати немає сенсу
          await writeFile(`${file}.br`, brotliCompressSync(body, { params: { [zlib.BROTLI_PARAM_QUALITY]: 11 } }));
          await writeFile(`${file}.gz`, gzipSync(body, { level: 9 }));
          n++;
        }
        console.log(`[precompress] стиснено файлів: ${n} (.br і .gz)`);
      },
    },
  };
}

// Сайт статичний: `pnpm build` створює папку dist/, яку віддає Caddy або nginx.
// Після змін рослин у CRM сайт перезбирається (див. docs/deploy.md → «Оновлення після змін у CRM»).
export default defineConfig({
  site: 'https://yaremiya.com',
  output: 'static',
  trailingSlash: 'ignore',
  integrations: [sitemap({ filter: (page) => !page.includes('/404') }), sitemapNoindex(), plantMedia(), precompress()],
  build: {
    // Сторінки — файлами (catalog/kvity.html), адреси — без слеша в кінці, як канонічні (/catalog/kvity).
    // Caddy й nginx шукають {path}.html (try_files).
    format: 'file',
    // Весь CSS (~9 КБ) — усередині сторінки: без окремих запитів, що блокують перше малювання.
    inlineStylesheets: 'always',
  },
  vite: {
    build: {
      // Скрипти й дрібні файли — окремими файлами, а не вбудованими в сторінку:
      // так політика безпеки (CSP) може дозволяти лише власні скрипти — script-src 'self'.
      assetsInlineLimit: 0,
    },
  },
});
