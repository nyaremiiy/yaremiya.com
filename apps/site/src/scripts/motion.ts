// Спокійні анімації появи під час прокрутки: лише opacity + transform, один раз, без бібліотек.
//
// Головне правило: вміст НІКОЛИ не схований за замовчуванням у CSS. Скрипт позначає
// (data-reveal) лише ті елементи, яких зараз не видно на екрані, і лише якщо людина не просила
// менше руху. Без JavaScript чи з prefers-reduced-motion — усе одразу видиме, як є.

/** Групи для «каскаду»: кожен наступний елемент — із затримкою step мс. */
const groups: { selector: string; step: number }[] = [
  { selector: '.catalog__intro, .about__text > :not(.facts), .season__intro, .order__head, .faq__intro, .contacts__intro', step: 0 },
  { selector: '.catalog__grid > .plant, .shop__grid > .plant', step: 60 },
  // Сторінка товару: заголовки блоків нижче першого екрана й міні-картки
  { selector: '.pr-sec__head, .pr-details__main > .acc, .pr-details__aside > *', step: 80 },
  { selector: '.minis > .mini', step: 60 },
  { selector: '.facts > .fact', step: 60 },
  { selector: '.now__list > li', step: 60 },
  { selector: '.faq__list > .faq-item', step: 60 },
];

const inView = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.top < innerHeight && r.bottom > 0;
};

export function initMotion() {
  if (!('IntersectionObserver' in window)) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('is-in');
        io.unobserve(e.target);
      }
    },
    { rootMargin: '0px 0px -8% 0px' },
  );

  for (const { selector, step } of groups) {
    // Каскад рахуємо всередині кожного батьківського блоку окремо.
    const byParent = new Map<Element, Element[]>();
    document.querySelectorAll(selector).forEach((el) => {
      const list = byParent.get(el.parentElement!) ?? [];
      list.push(el);
      byParent.set(el.parentElement!, list);
    });
    for (const list of byParent.values()) {
      let i = 0;
      for (const el of list as HTMLElement[]) {
        if (inView(el)) continue; // уже на екрані — не ховаємо
        el.dataset.reveal = '';
        // каскад не довший за ~0,5 с, навіть коли карток багато
        el.style.setProperty('--reveal-delay', `${Math.min(i++, 8) * step}ms`);
        io.observe(el);
      }
    }
  }

  // Сезон: смуги календаря «виростають» зліва направо, коли календар з'являється.
  const cal = document.querySelector<HTMLElement>('[data-season]');
  if (cal && !inView(cal)) {
    cal.querySelectorAll<HTMLElement>('.cal__bar').forEach((bar, i) => bar.style.setProperty('--grow-delay', `${i * 40}ms`));
    cal.dataset.grow = '';
    io.observe(cal);
  }
}
