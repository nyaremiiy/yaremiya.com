// Фото головного екрана — це LCP (найбільший елемент першого екрана).
// Ті самі параметри в Hero.astro (<Picture>) і в <link rel="preload"> у <head>,
// щоб браузер почав вантажити саме той файл, який потім покаже.
import { getImage } from 'astro:assets';
import heroImg from '../assets/images/hero-greenhouse.jpg';

export { heroImg };
export const heroWidths = [640, 800, 960, 1280, 1920, 2400]; // оригінал — 2400 px
export const heroSizes = '(max-width: 480px) calc(100vw - 16px), calc(100vw - 32px)';
// «Якість ~70» — міра для JPEG. Для AVIF 70 удвічі важче (87 КБ проти 44 КБ на телефоні) без видимої
// різниці; 55 — та сама картинка на око, а LCP на повільному інтернеті не страждає.
export const heroQuality = 55;

/** srcset у форматі AVIF — для попереднього завантаження. */
export async function heroPreload() {
  const img = await getImage({ src: heroImg, widths: heroWidths, format: 'avif', quality: heroQuality });
  return { srcset: img.srcSet.attribute, sizes: heroSizes };
}
