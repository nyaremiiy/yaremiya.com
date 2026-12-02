// Нормалізація тексту для пошуку в каталозі (і під час збирання, і в браузері):
// без урахування регістру, апострофів і різниці «ґ/г», зайві пробіли — один.
export function normalizeSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’'ʼ`‘]/g, '')
    .replace(/ґ/g, 'г')
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();
}
