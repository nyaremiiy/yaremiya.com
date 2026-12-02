/**
 * `pnpm db:ensure-categories` — додає в базу відсутні товарні категорії магазину
 * (перелік — `src/categories.ts`). Безпечно запускати повторно: нічого не видаляє
 * й не перейменовує.
 *
 * На основному сервері (`APP_ENV=production`) — лише з дозволу власника, з прапорцем `--yes`.
 */

import { closeDb } from "../src/db/client";
import { CATALOG_CATEGORIES, ensureCategories } from "../src/categories";
import { errorText, isProduction, requireEnv } from "./env";

requireEnv("DATABASE_URL");

if (isProduction && !process.argv.includes("--yes")) {
  console.error(
    "✗ Це основна база (APP_ENV=production). Запускайте лише з дозволу власника:\n" +
      "  pnpm db:ensure-categories --yes",
  );
  process.exit(1);
}

try {
  const added = await ensureCategories();
  if (added.length) {
    for (const slug of added) {
      console.log(`✓ додано категорію «${CATALOG_CATEGORIES.find((c) => c.slug === slug)?.name}» (${slug})`);
    }
  } else {
    console.log("· усі категорії вже є — нічого не змінено");
  }
} catch (err) {
  console.error(`✗ ${errorText(err)}`);
  process.exitCode = 1;
} finally {
  await closeDb();
}
