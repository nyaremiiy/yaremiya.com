// Картинка для соцмереж сторінки товару: головне фото, обрізане до 1200×630 (JPEG).
// Збирається разом із сайтом з файлів у UPLOADS_DIR. Товар без фото — сторінка бере /og/shop.jpg.
import type { APIRoute, GetStaticPaths } from 'astro';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { resolveMediaPath } from '@yaremiya/shared/media';
import { plants } from '../../../lib/data';

export const getStaticPaths = (() =>
  plants.filter((p) => p.photo).map((p) => ({ params: { slug: p.slug }, props: { src: p.photo!.src1600 } }))) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props }) => {
  const file = resolveMediaPath(String(props.src).replace(/^\/media\//, ''));
  if (!file) return new Response(null, { status: 404 });
  const jpg = await sharp(await readFile(file))
    .resize(1200, 630, { fit: 'cover', position: 'attention' })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();
  return new Response(new Uint8Array(jpg), { headers: { 'Content-Type': 'image/jpeg' } });
};
