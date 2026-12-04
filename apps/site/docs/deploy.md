# Як розгорнути сайт на власному сервері

Сайт — це набір звичайних файлів (HTML, CSS, фото). Їх збирає команда `pnpm build` у папку `apps/site/dist/`, а віддає відвідувачам вебсервер **Caddy** (рекомендую — сам налаштовує HTTPS) або **nginx**.

Нижче — кроки для сервера з Ubuntu/Debian. Команди виконуються на сервері через SSH.

## 1. Один раз: підготувати сервер

```bash
# Node.js 22+ і pnpm (потрібну для сайту Node 24 pnpm завантажить сам — див. devEngines у package.json)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs git
sudo corepack enable

# Папки для коду й для сайту
sudo mkdir -p /opt/yaremiya /var/www/yaremiya/releases
sudo chown -R $USER /opt/yaremiya /var/www/yaremiya

# Код сайту (адресу репозиторію підставте свою)
git clone <адреса-репозиторію> /opt/yaremiya
```

Якщо репозиторій приватний — додайте на сервері SSH-ключ «deploy key» у налаштуваннях репозиторію (лише читання).

## 2. Один раз: налаштування форм (необов'язково зараз)

Поки що форми лише показують подяку. Коли з'явиться сервіс, що пересилає заявки в Telegram, створіть на сервері файл `/opt/yaremiya/apps/site/.env` (зразок — `.env.example`):

```
PUBLIC_FORM_ENDPOINT=https://yaremiya.com/api/lead
PUBLIC_SUBSCRIBE_ENDPOINT=https://yaremiya.com/api/subscribe
```

Після зміни `.env` потрібно оновити сайт (крок 4) — адреса вшивається під час збірки.

## 2а. Один раз: замовлення з сайту в CRM

Кошик і оформлення на сайті надсилають замовлення в CRM (`https://crm.yaremiya.com/api/public/orders`). Докладно — `apps/crm/docs/orders.md`.

У **кореневому `/opt/yaremiya/.env`** (той самий, що читають CRM і збирання сайту; зразок — `/.env.example`):

```
# Адреса CRM для сайту (вшивається під час збирання). Порожньо — https://crm.yaremiya.com
PUBLIC_CRM_URL=
# Звідки CRM приймає замовлення. На тестовому сервері — його адреса, напр. https://test.yaremiya.com
SITE_ORIGIN=https://yaremiya.com
# ОБОВ'ЯЗКОВО: без нього CRM на сервері не приймає замовлень. Згенерувати: openssl rand -hex 32
PUBLIC_FORM_SECRET=
# Адреса CRM для посилань у Telegram
CRM_PUBLIC_URL=https://crm.yaremiya.com
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
NOVA_POSHTA_API_KEY=
```

**Після оновлення з 2026-12-04:** `pnpm db:migrate` (нові таблиці замовлень, міграція `0003_orders.sql` — лише додає) і **скопіюйте свіжий `Caddyfile` або `nginx.conf`** (команди — крок 3): у них дозвіл сайту звертатися до CRM (CSP `connect-src`) і `no-cache` для `/data/cart-catalog.json`. Без нового файлу браузер заблокує надсилання замовлення.

Після зміни `.env`: перезапустити CRM і, якщо міняли `PUBLIC_CRM_URL`, — перезібрати сайт (крок 4). Якщо адреса CRM інша, ніж `https://crm.yaremiya.com`, допишіть її в CSP `connect-src` у `Caddyfile` / `nginx.conf`.

**Telegram-сповіщення про нові замовлення (необов'язково):**
1. У Telegram відкрийте **@BotFather** → `/newbot` → назва (напр. «ЯРЕМІЯ замовлення») → ім'я бота латиницею, що закінчується на `bot`. BotFather надішле **токен** — це `TELEGRAM_BOT_TOKEN`. Нікому його не показуйте й не кладіть у репозиторій.
2. **chat_id:** створіть групу для команди, додайте туди бота й напишіть у групі будь-яке повідомлення. Відкрийте в браузері `https://api.telegram.org/bot<ТОКЕН>/getUpdates` — у відповіді знайдіть `"chat":{"id":-100…}`. Це число (з мінусом) — `TELEGRAM_CHAT_ID`. Для особистих повідомлень — напишіть боту самі й візьміть `id` зі свого чату.
3. Перезапустіть CRM. Помилка Telegram ніколи не ламає замовлення — лише пишеться в журнал CRM.

**Нова пошта — підказки міст і відділень (необов'язково):** в особистому кабінеті Нової пошти (business.novaposhta.ua або застосунок) → Налаштування → Безпека → **API-ключ** → створити. Впишіть у `NOVA_POSHTA_API_KEY` і перезапустіть CRM. Ключ лишається на сервері CRM (сайт питає підказки через CRM, відповіді кешуються на 24 год). Без ключа на сайті — звичайні текстові поля.

## 3. Один раз: вебсервер і HTTPS

Спершу в налаштуваннях домену (у реєстратора) створіть записи **A** для `yaremiya.com` і `www.yaremiya.com` з IP-адресою сервера.

### Варіант А — Caddy (рекомендую)

```bash
sudo apt install -y caddy
sudo cp /opt/yaremiya/apps/site/deploy/Caddyfile /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

Caddy сам отримає сертифікат Let's Encrypt і буде його оновлювати, а також увімкне HTTP/2 і HTTP/3 (для HTTP/3 відкрийте UDP-порт 443: `sudo ufw allow 443/udp`). Стиснення, кешування й заголовки безпеки вже прописані у `Caddyfile` — див. розділ «Швидкість і безпека» нижче.

### Варіант Б — nginx

```bash
sudo apt install -y nginx certbot python3-certbot-nginx
sudo certbot certonly --nginx -d yaremiya.com -d www.yaremiya.com
sudo cp /opt/yaremiya/apps/site/deploy/nginx.conf /etc/nginx/sites-available/yaremiya
sudo ln -s /etc/nginx/sites-available/yaremiya /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

Certbot сам оновлює сертифікат за розкладом. Для Brotli в nginx потрібен модуль (`sudo apt install libnginx-mod-brotli`, потім розкоментувати `brotli_static on;` у `nginx.conf`); без нього працює gzip.

## 3а. Один раз: база, фото й автоматичне оновлення після змін у CRM

Рослини на сайті беруться з бази PostgreSQL (їх змінюють у CRM). Сайт читає базу **під час збирання**, тому:

1. У `/opt/yaremiya/.env` (зразок — `.env.example` у корені) мають бути:
   - `DATABASE_URL` — адреса основної бази;
   - `UPLOADS_DIR` — папка фото поза репозиторієм, наприклад `/var/lib/yaremiya/uploads` (`sudo mkdir -p … && sudo chown yaremiya …`). Ту саму папку використовує CRM;
   - `SITE_REBUILD_URL=http://127.0.0.1:8790/rebuild` і `SITE_REBUILD_SECRET` — випадковий рядок (`openssl rand -hex 32`).
2. Запустити сервіс, який перезбирає сайт після змін у CRM:
   ```bash
   sudo cp /opt/yaremiya/apps/site/deploy/yaremiya-site-rebuilder.service /etc/systemd/system/
   # у файлі сервісу перевірте User= — користувач, якому належать /opt/yaremiya і /var/www/yaremiya
   sudo systemctl daemon-reload && sudo systemctl enable --now yaremiya-site-rebuilder
   journalctl -u yaremiya-site-rebuilder -f   # журнал
   ```
   Як це працює: після збереження рослини CRM надсилає сервісу сигнал; той чекає 60 с (кілька змін підряд — одне збирання), збирає сайт (`update-site.sh --rebuild`) і миттєво підміняє його. Сервіс слухає лише `127.0.0.1` і приймає сигнал тільки із секретом. Якщо збирання не вдалося (наприклад, база недоступна) — лишається попередня версія сайту.
3. Фото рослин копіюються в кожну версію сайту (`/media/...`), Caddy/nginx віддають їх як звичайні файли з довгим кешем.

Вручну перезібрати сайт з бази: `bash /opt/yaremiya/apps/site/deploy/update-site.sh --rebuild`. Локально: `pnpm site:rebuild`.

## 4. Оновити сайт (щоразу після змін)

```bash
bash /opt/yaremiya/apps/site/deploy/update-site.sh
```

Скрипт забирає свіжий код, встановлює залежності, застосовує міграції бази (`pnpm db:migrate`, на основному сервері — з резервною копією), збирає сайт і миттєво перемикає на нову версію. Зберігаються 5 останніх версій.

Якщо щось пішло не так — повернути попередню версію:

```bash
bash /opt/yaremiya/apps/site/deploy/update-site.sh --rollback
```

## Швидкість і безпека (що вже налаштовано)

**Адреси сторінок.** Сторінки збираються файлами (`build.format: 'file'`): `/shop` → `shop.html`, `/shop/kvity` → `shop/kvity.html`, адреси без слеша в кінці (як канонічні й у sitemap). Caddy й nginx шукають `{path}.html` (`try_files`). **Після оновлення з 2026-12-02 (каталог) скопіюйте на сервер свіжий `Caddyfile` або `nginx.conf`** (команди — вище, «Варіант А / Б»): у старому nginx.conf адреса `/shop` не відкривалася б.

**Стиснення.** Під час збирання (`pnpm build`) поруч із кожним текстовим файлом (HTML, CSS, JS, SVG, JSON, XML, TXT) створюються готові `.br` (Brotli) і `.gz` (gzip) — інтеграція `precompress` в `astro.config.mjs`. Caddy віддає їх через `file_server { precompressed br gzip }`, nginx — через `gzip_static` (і `brotli_static` з модулем). Сервер не витрачає процесор на стиснення кожного запиту.

**Протоколи.** HTTPS обов'язково; HTTP/2 — увімкнено; HTTP/3 — Caddy сам (потрібен UDP 443), nginx — див. закоментовані рядки в `nginx.conf`.

**Кешування** (заголовок `Cache-Control`):

| Що | Адреса | Кеш |
|---|---|---|
| Файли з «відбитком» у назві: CSS, JS, шрифти, оптимізовані фото | `/_astro/*` | рік, `immutable` |
| Фото рослин з CRM | `/media/*` | рік, `immutable` |
| Логотип, іконки, декор, картинка для соцмереж, маніфест | `/logo/*`, `/icons/*`, `/decor/*`, `/og/*`, `favicon.*` … | тиждень |
| Сторінки (HTML) | `/`, `*.html`, `/shop`, `/shop/*`, `/tovar/*`, `/koshyk`, `/oformlennia`… | `no-cache` — браузер щоразу перевіряє, чи нема нової версії |
| Дані кошика (ціни, наявність) | `/data/cart-catalog.json` | `no-cache` — після перезбирання ціни в кошику одразу свіжі |

Якщо змінили логотип чи картинку для соцмереж (назви без відбитка) — у браузерах відвідувачів нова з'явиться протягом тижня; щоб одразу — змініть назву файлу.

**Заголовки безпеки:**
- `Strict-Transport-Security` — браузер завжди відкриває сайт (і піддомени, зокрема CRM) лише через HTTPS;
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`, `Permissions-Policy` (без камери, мікрофона, геолокації);
- `Content-Security-Policy` — сторінка може виконувати лише власні скрипти (`script-src 'self'`); стилі — власні й вбудовані; фото, шрифти — лише з yaremiya.com; запити — з yaremiya.com і `https://crm.yaremiya.com` (замовлення, з 2026-12-04); у фреймі — лише Google Карти; форми надсилаються лише на свій сервер. Перевірено локально: сайт, форма, фасад карти й сама карта працюють без жодного порушення.
  - Додаєте аналітику чи інший зовнішній сервіс — допишіть його адреси в CSP (у `Caddyfile` і `nginx.conf`, змінна `$csp`), напр. для Google Analytics: `script-src 'self' https://www.googletagmanager.com; connect-src 'self' https://*.google-analytics.com; img-src 'self' data: https://*.google-analytics.com`.
  - Форми відправляються на `/api/...` того ж домену — CSP це вже дозволяє. Якщо сервіс заявок буде на іншій адресі — додайте її в `connect-src`.
- Збирання не вбудовує скрипти в сторінку (`vite.build.assetsInlineLimit: 0` в `astro.config.mjs`) — саме тому CSP може бути суворою. Не вимикайте це без зміни CSP.

## Перевірка після запуску

- https://yaremiya.com відкривається із замочком;
- http:// і www перенаправляють на https://yaremiya.com;
- https://yaremiya.com/sitemap-index.xml і /robots.txt відкриваються;
- перевірка розмітки для Google: https://search.google.com/test/rich-results — без помилок для `GardenStore` (LocalBusiness), `FAQPage`, `ItemList`/`Product`;
- PageSpeed Insights: https://pagespeed.web.dev/ для `https://yaremiya.com` — ціль: телефон ≥ 90, комп'ютер ≥ 95, SEO 100, доступність ≥ 95, Best Practices 100; LCP < 2,5 с, INP < 200 мс, CLS < 0,1 (результати записати в `docs/decisions.md`);
- заголовки: https://securityheaders.com/?q=yaremiya.com — має бути A або A+;
- стиснення: `curl -sI -H 'Accept-Encoding: br' https://yaremiya.com/ | grep -i content-encoding` → `br`.
