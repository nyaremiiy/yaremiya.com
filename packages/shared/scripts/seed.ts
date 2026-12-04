/**
 * `pnpm db:seed` — демо-користувачі для локальної й тестової бази.
 * На основному сервері (`APP_ENV=production`) відмовляється працювати.
 *
 * Паролі демо-користувачів не зберігаються в репозиторії: команда
 * генерує випадкові й показує їх один раз у терміналі.
 */

import { randomBytes } from "node:crypto";
import { asc, count, eq, like, sql } from "drizzle-orm";
import { auditLog, orderEvents, orderItems, orders, plantPhotos, plantSizes, plants, users, type Role } from "../src/db/schema";
import { closeDb, getDb } from "../src/db/client";
import { hashPassword } from "../src/users";
import path from "node:path";
import { isProduction, repoRoot, requireEnv, errorText } from "./env";
import { addPhoto, createPlantIfMissing, type PlantInput } from "./plant-data";
import { ensureCategories } from "../src/categories";

if (isProduction) {
  console.error("✗ db:seed заборонено на основному сервері (APP_ENV=production).");
  process.exit(1);
}
requireEnv("DATABASE_URL");

const DEMO: { login: string; name: string; role: Role; isActive: boolean }[] = [
  { login: "demo.manager", name: "Менеджер", role: "manager", isActive: true },
  { login: "demo.oksana", name: "Оксана", role: "worker", isActive: true },
  { login: "demo.ivan", name: "Іван", role: "worker", isActive: false },
];

const photo = (file: string) => path.join(repoRoot, "apps/site/src/assets/images/plants", file);
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/* Тексти сторінки товару (як у макеті «Товар — рослина» і «Товар — для саду»). */
const LAVENDER_PAGE = {
  shortDescription: "Компактний ароматний кущ із темно-фіолетовими суцвіттями — для бордюрів, клумб і доріжок.",
  description:
    "Хідкот — один із найулюбленіших сортів англійської лаванди. Кущик компактний і охайний, а суцвіття насиченого фіолетового кольору тримаються все літо й наповнюють сад ароматом.\n\n" +
    "Лаванда гарна в бордюрах, уздовж доріжок, на альпійських гірках і у великих вазонах. Її люблять бджоли й метелики, а зрізані суцвіття можна сушити для саше й букетів.",
  care:
    "Світло: Повне сонце — що більше, то рясніше цвітіння.\n" +
    "Полив: Помірний, лише коли ґрунт просохне. Не терпить застою води.\n" +
    "Ґрунт: Легкий, добре дренований; на важких ґрунтах додайте піску чи гравію.\n" +
    "Обрізка: Після цвітіння зріжте суцвіття, навесні злегка підформуйте кущ.\n" +
    "Зимівля: Добре зимує на Львівщині; у малосніжну зиму молоді кущі можна присипати мульчею.",
  specs: [
    { label: "Світло", value: "повне сонце" },
    { label: "Зимує", value: "без укриття" },
    { label: "Дорослий кущ", value: "40–60 см" },
    { label: "Цвітіння", value: "червень – серпень" },
  ],
};

const FERTILIZER_PAGE = {
  shortDescription: "Гранульоване добриво тривалої дії: густа зелень без пожовтіння й рівний приріст за сезон.",
  description:
    "Збалансоване добриво для вічнозелених рослин: азот — для густої зелені, калій і магній — щоб хвоя й листя не жовтіли, мікроелементи — для здорового росту.\n\n" +
    "Гранули розчиняються поступово, тому одного внесення вистачає на 2–3 місяці. Підходить для рослин у ґрунті й у великих горщиках.",
  care:
    "Коли: Перше внесення — у квітні, повторне — у червні. Після середини серпня не підживлюйте, щоб рослини встигли підготуватися до зими.\n" +
    "Скільки: 30–40 г під дорослий кущ, 15–20 г під молоду рослину або на 1 метр живоплоту.\n" +
    "Як: Розсипте гранули по колу під кроною, злегка загорніть у ґрунт і полийте.\n" +
    "Зберігання: У сухому місці, щільно закритим, подалі від дітей і тварин.",
  specs: [
    { label: "Для рослин", value: "самшит, туя, ялівець, лаванда" },
    { label: "Коли вносити", value: "квітень – серпень" },
    { label: "Норма", value: "30–40 г під кущ" },
    { label: "Діє", value: "до 3 місяців" },
  ],
};

const FERTILIZER_SIZES = [
  { pot: "1 кг", height: "на 25–30 кущів", price: 180, stock: 20 },
  { pot: "3 кг", height: "на 80–90 кущів", price: 450, stock: 8 },
];

const DEMO_PLANTS: PlantInput[] = [
  {
    slug: "lavanda-vuzkolysta-khidkot", name: "Лаванда вузьколиста Хідкот", latinName: "Lavandula angustifolia ‘Hidcote’",
    categorySlug: "dekoratyvni-kushchi", ...LAVENDER_PAGE,
    status: "in_stock", isVisible: true, seasonMonths: range(3, 9), conditions: { sun: true, hardy: true },
    sizes: [
      { pot: "0,5 л", height: "10–15 см", price: 90, stock: 30 },
      { pot: "2 л", height: "25–30 см", price: 180, stock: 12 },
      { pot: "3 л", height: "30–40 см", price: 250, stock: 4 },
    ],
    photoFile: photo("lavender-bush.jpg"), morePhotos: [photo("lavender-sapling.jpg")], sort: 1,
  },
  {
    slug: "lavanda-vuzkolysta-manstead", name: "Лаванда вузьколиста Манстед", categorySlug: "dekoratyvni-kushchi",
    shortDescription: "Світло-лавандові суцвіття, дуже зимостійка", status: "in_stock", isVisible: true,
    seasonMonths: range(3, 9), conditions: { sun: true, hardy: true },
    sizes: [{ pot: "0,5 л", height: "10–15 см", price: 85, stock: 30 }], photoFile: photo("lavender-sapling.jpg"), sort: 2,
  },
  {
    slug: "lavanda-doroslyi-kushch", name: "Лаванда — дорослий кущ", categorySlug: "dekoratyvni-kushchi",
    shortDescription: "Готовий кущ, цвіте вже цього сезону", status: "low", isVisible: true, seasonMonths: range(3, 9),
    sizes: [{ pot: "2 л", height: "30–40 см", price: 180, stock: 4 }], photoFile: photo("lavender-bush.jpg"), sort: 3,
  },
  {
    slug: "samshyt-vichnozelenyi-demo", name: "Самшит вічнозелений", categorySlug: "dekoratyvni-kushchi",
    shortDescription: "Для бордюрів і фігурної стрижки", status: "in_stock", isVisible: true, seasonMonths: range(2, 10),
    sizes: [
      { pot: "0,5 л", height: "15–20 см", price: 60, stock: 40 },
      { pot: "3 л", height: "30–35 см", price: 250, stock: 22 },
    ],
    photoFile: photo("boxwood-ball.jpg"), sort: 4,
  },
  {
    slug: "samshyt-sformovana-kulia", name: "Самшит — сформована куля", categorySlug: "dekoratyvni-kushchi",
    shortDescription: "Готова куля для входу чи тераси", status: "low", isVisible: true, seasonMonths: range(2, 10),
    sizes: [{ pot: "10 л", height: "40 см", price: 900, stock: 2 }], photoFile: photo("boxwood-ball.jpg"), sort: 5,
  },
  {
    slug: "khryzantema-kushchova-bila", name: "Хризантема кущова біла", categorySlug: "kvity",
    shortDescription: "Низькоросла, цвіте до перших морозів", status: "in_stock", isVisible: true, seasonMonths: range(7, 10),
    sizes: [{ pot: "2 л", price: 100, stock: 38 }], photoFile: photo("chrysanthemum-bush.jpg"), sort: 6,
  },
  {
    slug: "khryzantema-multyflora-zhovta", name: "Хризантема мультифлора жовта", categorySlug: "kvity",
    shortDescription: "Сама формує кулю, вкриту дрібними квітами", status: "in_stock", isVisible: true, seasonMonths: range(7, 10),
    sizes: [{ pot: "3 л", price: 150, stock: 24 }], photoFile: photo("chrysanthemum-multiflora.jpg"), sort: 7,
  },
  {
    slug: "khryzantema-multyflora-rozheva", name: "Хризантема мультифлора рожева", categorySlug: "kvity",
    shortDescription: "Сама формує кулю, вкриту дрібними квітами", status: "low", isVisible: true, seasonMonths: range(7, 10),
    sizes: [{ pot: "3 л", price: 150, stock: 3 }], photoFile: photo("chrysanthemum-multiflora.jpg"), sort: 8,
  },
  {
    slug: "samshyt-dlia-zhyvoplotu-demo", name: "Самшит для живоплоту", categorySlug: "sadzhantsi",
    shortDescription: "Молоді саджанці 15–20 см — гуртом дешевше", status: "in_stock", isVisible: true, seasonMonths: range(2, 10),
    sizes: [{ pot: "0,5 л", price: 55, unit: "шт", stock: 210 }], photoFile: photo("boxwood-hedge.jpg"), sort: 9,
  },
  {
    slug: "petuniia-ampelna-demo", name: "Петунія ампельна", categorySlug: "rozsada-kvitiv",
    shortDescription: "Для підвісних кашпо й балконів", status: "preorder", isVisible: true, seasonMonths: range(3, 5),
    sizes: [{ pot: "касета", price: null, stock: 0 }], photoFile: photo("petunia-cascade.jpg"), sort: 10,
  },
  {
    slug: "petuniia-krupnokvitkova-makhrova", name: "Петунія крупноквіткова махрова", categorySlug: "rozsada-kvitiv",
    shortDescription: "Великі махрові квіти для клумб і вазонів", status: "preorder", isVisible: false, seasonMonths: range(3, 5),
    sizes: [{ pot: "касета", price: null, stock: 0 }], photoFile: photo("petunia-grandiflora.jpg"), sort: 11,
  },
  {
    slug: "tomat-cherri-demo", name: "Томат черрі", categorySlug: "rozsada-ovochiv",
    shortDescription: "Розсада у касетах", status: "preorder", isVisible: false, archived: true, seasonMonths: range(2, 4),
    sizes: [{ pot: "касета", price: 25, unit: "шт", stock: 0 }], sort: 12,
  },
];

/**
 * Демо-товари для саду (як у макеті «Каталог — комп'ютер»): без фото, по 2–4 в кожній категорії.
 * `sort` — щоб у «Спершу популярні» товари стояли впереміш із рослинами, як у макеті.
 */
const year = range(0, 11);
const good = (
  slug: string, name: string, categorySlug: string, shortDescription: string, price: number, sort: number,
  status: PlantInput["status"] = "in_stock",
): PlantInput => ({
  slug, name, categorySlug, shortDescription, status, isVisible: true, seasonMonths: year,
  sizes: [{ pot: "1 шт", price, stock: status === "low" ? 3 : 20 }], sort,
});

const DEMO_GOODS: PlantInput[] = [
  good("nasinnia-tomatu-cherri", "Насіння томату черрі", "nasinnia", "Пакет 0,1 г · для теплиці й відкритого ґрунту", 25, 6),
  good("nasinnia-ohirka-dlia-teplytsi", "Насіння огірка для теплиці", "nasinnia", "Пакет 10 шт · самозапильний гібрид", 35, 14),
  good("nasinnia-petunii-sumish", "Насіння петунії, суміш", "nasinnia", "Пакет 10 драже · яскраві кольори", 30, 18),
  {
    ...good("dobryvo-dlia-khvoinykh-i-samshytu", "Добриво для хвойних і самшиту", "dobryva", "", 180, 3),
    ...FERTILIZER_PAGE,
    sizes: FERTILIZER_SIZES,
  },
  good("kompleksne-dobryvo-dlia-kvitiv", "Комплексне добриво для квітів", "dobryva", "Рідке, 1 л · для клумб і вазонів", 140, 15),
  good("kora-sosnova-mulcha", "Кора соснова — мульча", "dobryva", "Мішок 60 л · фракція 2–4 см", 190, 16, "low"),
  good("hrunt-dlia-rozsady", "Ґрунт для розсади", "dobryva", "Мішок 20 л · легкий, з перлітом", 120, 21),
  good("horshchyk-keramichnyi-z-piddonom", "Горщик керамічний з піддоном", "horshchyky", "Теракота, 3 л і 5 л · для лаванди й самшиту", 220, 8, "low"),
  good("kashpo-pidvisne", "Кашпо підвісне", "horshchyky", "Пластик, 4 л · з гачком, для петуній", 160, 19),
  good("horshchyky-dlia-rozsady", "Горщики для розсади", "horshchyky", "Набір 20 шт · торф'яні, 8 см", 90, 22),
  good("sitka-shpalerna-dlia-ohirkiv", "Сітка шпалерна для огірків", "sitky", "2 × 10 м · міцна, на кілька сезонів", 230, 10),
  good("opora-dlia-kvitiv-kiltse", "Опора для квітів — кільце", "sitky", "Висота 60 см · для півоній і хризантем", 95, 20),
  good("sekator-sadovyi", "Секатор садовий", "instrumenty", "Сталеві леза · для гілок до 2 см", 350, 17),
  good("sovok-sadovyi", "Совок садовий", "instrumenty", "Нержавіюча сталь · дерев'яна ручка", 150, 23),
  good("rukavychky-sadovi", "Рукавички садові", "instrumenty", "З латексним покриттям · розмір M і L", 60, 24, "preorder"),
];


/**
 * Демо-замовлення (з 2026-12-04) — лише вигадані люди й номери `+380 00 000 00 0X`
 * (справжні номери операторів так не починаються). Додаються, лише якщо таких ще немає.
 */
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
const DEMO_ORDERS = [
  { n: 1, name: "Оксана", last: "Демченко", status: "new", via: "viber", delivery: "nova_poshta", city: "Львів", branch: "Відділення №12", address: null, ago: 1, items: [["lavanda-vuzkolysta-khidkot", 6], ["samshyt-vichnozelenyi-demo", 2], ["petuniia-ampelna-demo", 2]], comment: "Зателефонуйте після 18:00, будь ласка" },
  { n: 2, name: "Андрій", last: null, status: "confirmed", via: "call", delivery: "pickup", city: null, branch: null, address: null, ago: 5, items: [["khryzantema-multyflora-zhovta", 3]], comment: null },
  { n: 3, name: "Марія", last: null, status: "packed", via: "whatsapp", delivery: "local", city: "Яворів", branch: null, address: "вул. Демонстраційна, 1", ago: 26, items: [["samshyt-dlia-zhyvoplotu-demo", 10], ["kora-sosnova-mulcha", 1]], comment: null },
  { n: 4, name: "Ірина", last: "Приклад", status: "done", via: "telegram", delivery: "ukrposhta", city: "Самбір", branch: "81400", address: null, ago: 72, items: [["nasinnia-tomatu-cherri", 4]], comment: null },
  { n: 5, name: "Петро", last: null, status: "cancelled", via: "call", delivery: "pickup", city: null, branch: null, address: null, ago: 50, items: [["lavanda-doroslyi-kushch", 1]], comment: null },
] as const;

async function seedOrders() {
  const [{ n: existing }] = await db.select({ n: count() }).from(orders).where(like(orders.phoneNormalized, "38000000000%"));
  if (existing > 0) {
    console.log("· демо-замовлення — уже є, пропускаю");
    return;
  }
  for (const o of DEMO_ORDERS) {
    const rows: { plantId: number; sizeId: number; name: string; label: string; price: number | null; qty: number; pre: boolean }[] = [];
    for (const [slug, qty] of o.items) {
      const [p] = await db.select({ id: plants.id, name: plants.name, status: plants.status }).from(plants).where(eq(plants.slug, slug)).limit(1);
      if (!p) continue;
      const [size] = await db.select().from(plantSizes).where(eq(plantSizes.plantId, p.id)).orderBy(asc(plantSizes.sort)).limit(1);
      if (!size) continue;
      rows.push({ plantId: p.id, sizeId: size.id, name: p.name, label: size.pot, price: size.price, qty, pre: p.status === "preorder" });
    }
    if (!rows.length) continue;
    const itemsTotal = rows.reduce((sum, r) => sum + (r.price ?? 0) * r.qty, 0);
    const at = hoursAgo(o.ago);
    const later = hoursAgo(Math.max(o.ago - 1, 0));
    const phone = `38000000000${o.n}`;
    await db.transaction(async (tx) => {
      const [order] = await tx
        .insert(orders)
        .values({
          status: o.status,
          source: "site",
          customerName: o.name,
          customerLastName: o.last,
          phone: `+380 00 000 00 0${o.n}`,
          phoneNormalized: phone,
          contactVia: o.via,
          deliveryMethod: o.delivery,
          deliveryCity: o.city,
          deliveryBranch: o.branch,
          deliveryAddress: o.address,
          ttn: o.status === "done" && o.delivery === "ukrposhta" ? "0500000000000" : null,
          itemsTotal,
          total: itemsTotal,
          isPaid: o.status === "done",
          paidAt: o.status === "done" ? later : null,
          customerComment: o.comment,
          cancelReason: o.status === "cancelled" ? "Клієнт передумав" : null,
          viewedAt: o.status === "new" ? null : later,
          createdAt: at,
          updatedAt: later,
          confirmedAt: ["confirmed", "packed", "done"].includes(o.status) ? later : null,
          packedAt: ["packed", "done"].includes(o.status) ? later : null,
          shippedAt: o.status === "done" ? later : null,
          doneAt: o.status === "done" ? later : null,
          cancelledAt: o.status === "cancelled" ? later : null,
        })
        .returning({ id: orders.id, number: orders.number });
      await tx.insert(orderItems).values(
        rows.map((r, i) => ({ orderId: order.id, plantId: r.plantId, sizeId: r.sizeId, name: r.name, sizeLabel: r.label, unitPrice: r.price, qty: r.qty, isPreorder: r.pre, sort: i })),
      );
      await tx.insert(orderEvents).values({ orderId: order.id, type: "created", text: "Демо-замовлення (pnpm db:seed)", createdAt: at });
      console.log(`✓ демо-замовлення №${order.number} (${o.status})`);
    });
  }
}

const db = getDb();
try {
  for (const u of DEMO) {
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.login}) = ${u.login}`)
      .limit(1);
    if (existing) {
      console.log(`· ${u.login} — уже є, пропускаю`);
      continue;
    }
    const password = randomBytes(9).toString("base64url");
    await db.insert(users).values({ ...u, passwordHash: await hashPassword(password) });
    await db.insert(auditLog).values({
      action: "user_created",
      target: u.login,
      details: { role: u.role, via: "seed" },
    });
    console.log(`✓ ${u.login} (${u.name}, ${u.role}${u.isActive ? "" : ", вимкнено"}) — пароль: ${password}`);
  }
  console.log("Паролі показано лише зараз — збережіть, якщо потрібні.");

  // Товарні категорії магазину (лише відсутні; нічого не перейменовує).
  for (const slug of await ensureCategories()) console.log(`✓ категорія ${slug}`);

  // Демо-рослини (як на еталонах CRM). Фото — тестові з сайту. Потім — товари для саду без фото.
  for (const plant of [...DEMO_PLANTS, ...DEMO_GOODS]) {
    const ok = await createPlantIfMissing(plant, "seed");
    console.log(`${ok ? "✓" : "·"} рослина «${plant.name}»${ok ? "" : " — уже є"}`);
  }
  // Сторінка товару (з 2026-12-03): у базі, створеній раніше, дописуємо тексти, характеристики й друге фото
  // лаванди та добрива — лише якщо характеристик ще немає (нічого, заповненого вручну, не перезаписуємо).
  // Добриву — ще й фасування 1 кг / 3 кг замість демо-розміру «1 шт».
  for (const [slug, page, extraPhoto, newSizes] of [
    ["lavanda-vuzkolysta-khidkot", LAVENDER_PAGE, photo("lavender-sapling.jpg"), null],
    ["dobryvo-dlia-khvoinykh-i-samshytu", FERTILIZER_PAGE, null, FERTILIZER_SIZES],
  ] as const) {
    const [row] = await db
      .select({ id: plants.id, name: plants.name, specs: plants.specs })
      .from(plants)
      .where(eq(plants.slug, slug))
      .limit(1);
    if (!row || row.specs.length) continue;
    await db.update(plants).set({ ...page, specs: [...page.specs] }).where(eq(plants.id, row.id));
    const [{ n }] = await db.select({ n: count() }).from(plantPhotos).where(eq(plantPhotos.plantId, row.id));
    if (extraPhoto && n < 2) await addPhoto(row.id, extraPhoto, row.name, n);
    if (newSizes) {
      const old = await db.select({ pot: plantSizes.pot }).from(plantSizes).where(eq(plantSizes.plantId, row.id));
      if (old.length === 1 && old[0].pot === "1 шт") {
        await db.delete(plantSizes).where(eq(plantSizes.plantId, row.id));
        await db.insert(plantSizes).values(newSizes.map((x, i) => ({ ...x, plantId: row.id, sort: i })));
      }
    }
    console.log(`✓ сторінка товару «${row.name}» — тексти й характеристики`);
  }
  await seedOrders();
  console.log("Демо-дані готові.");
} catch (err) {
  console.error(`✗ ${errorText(err)}`);
  process.exitCode = 1;
} finally {
  await closeDb();
}
