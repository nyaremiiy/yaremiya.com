// Єдина точка доступу до даних рослин і сезону для сайту (сезон — з data/season.json).
// Рослини беруться з бази (PostgreSQL) через @yaremiya/shared під час збирання сайту:
// лише ті, що «Показувати на сайті» й не в архіві. Змінюються в CRM (розділ «Рослини»).
// apps/site/data/plants.json — лише резерв для `pnpm db:import-plants`, сайт його не читає.
import { getSiteCatalog, type SiteCategory, type SitePlant } from '@yaremiya/shared/plants';
import { closeDb } from '@yaremiya/shared/db';
import seasonData from '../../data/season.json';

export type StatusId = SitePlant['status'];
export type Plant = SitePlant;

export interface Status {
  /** Бейдж на картці. */
  text: string;
  /** Коротко — у фільтрі «Наявність». */
  short: string;
  bg: string;
  fg: string;
  /** Крапка у фільтрі «Наявність». */
  dot: string;
}

export interface SeasonRow {
  name: string;
  kind: string;
  /** Суцільні проміжки місяців (0 = січень). */
  segments: { from: number; to: number }[];
}

async function loadCatalog() {
  try {
    return await getSiteCatalog();
  } catch (err) {
    throw new Error(
      `Не вдалося прочитати рослини з бази: ${(err as Error).message}\n` +
        'Перевірте DATABASE_URL у файлі .env у корені репозиторію (і що база запущена).',
    );
  } finally {
    await closeDb();
  }
}

const catalog = await loadCatalog();

// «Мало» → «Закінчується» з 2026-12-02 (див. docs/decisions.md).
export const statuses: Record<StatusId, Status> = {
  in_stock: { text: 'В наявності', short: 'В наявності', bg: '#E6F0DE', fg: '#3F6130', dot: '#4D7339' },
  low: { text: 'Закінчується', short: 'Закінчується', bg: '#F7EBD6', fg: '#7A4F0E', dot: '#B7791F' },
  preorder: { text: 'Передзамовлення на весну', short: 'Передзамовлення', bg: '#ECEFEA', fg: '#3E4C3B', dot: '#9AA596' },
};

export const plants: Plant[] = catalog.plants;
/** Усі категорії з бази (зокрема порожні), у порядку `sort`. */
export const categories: SiteCategory[] = catalog.categories;

/**
 * Порядок для «Популярне зараз»: спершу «В наявності», потім «Закінчується», потім передзамовлення;
 * усередині — як у базі (поле sort з CRM, потім свіжіше оновлені).
 */
const rank: Record<StatusId, number> = { in_stock: 0, low: 1, preorder: 2 };
export const popularOrder: Plant[] = plants
  .map((p, i) => ({ p, i }))
  .sort((a, b) => rank[a.p.status] - rank[b.p.status] || a.i - b.i)
  .map((x) => x.p);

/**
 * Сезонний календар — з `data/season.json`, згрупований: «Рослини» і «Для саду».
 * (До 2026-12-01 рядки рахувалися з «Сезону продажу» рослин у базі; коли в CRM з'явиться
 * сезон і для товарів — можна повернути розрахунок з бази, див. docs/decisions.md.)
 */
export interface SeasonGroup {
  title: string;
  rows: SeasonRow[];
}

export const season = {
  months: seasonData.months as string[],
  monthsFull: seasonData.monthsFull as string[],
  /** Місцевий відмінок: «у грудні». */
  monthsIn: seasonData.monthsIn as string[],
  groups: seasonData.groups.map((g) => ({
    title: g.title,
    rows: g.rows.map((r) => ({ name: r.name, kind: r.kind, segments: [{ from: r.from, to: r.to }] })),
  })) as SeasonGroup[],
};
