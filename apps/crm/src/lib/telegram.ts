/**
 * Сповіщення в Telegram про нове замовлення (необов'язково).
 * Працює, лише якщо в `.env` задано TELEGRAM_BOT_TOKEN і TELEGRAM_CHAT_ID
 * (як створити бота й дізнатись chat_id — apps/site/docs/deploy.md).
 * Помилка Telegram ніколи не ламає замовлення — лише пишеться в журнал сервера.
 */

export function telegramEnabled(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim());
}

/** Адреса CRM для посилань у повідомленнях. */
export function crmPublicUrl(): string {
  return (process.env.CRM_PUBLIC_URL?.trim() || "https://crm.yaremiya.com").replace(/\/$/, "");
}

/** Надіслати текст (без розмітки). Не кидає помилок. Повертає, чи вдалося. */
export async function sendTelegram(text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      // Токен у журнал не пишемо — лише код відповіді.
      console.error(`Telegram: не надіслано (HTTP ${res.status}).`);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Telegram: не надіслано —", (err as Error).name);
    return false;
  }
}
