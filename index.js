import { WEBHOOK_SECRET } from "./config.js";
import { routeUpdate } from "./router.js";

/**
 * Универсальный обработчик запроса в стиле Web Fetch API
 * (подходит для Cloudflare Workers, Vercel Edge и обёрток Node/Cloud Functions).
 */
export async function handleHttpRequest(request) {
  if (request.method !== "POST") {
    return new Response("OK", { status: 200 });
  }

  if (WEBHOOK_SECRET) {
    const headerSecret = request.headers.get("x-telegram-bot-api-secret-token");
    if (headerSecret !== WEBHOOK_SECRET) {
      return new Response("Forbidden", { status: 403 });
    }
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return new Response("Bad Request", { status: 400 });
  }

  try {
    await routeUpdate(update);
  } catch (err) {
    console.error("Ошибка обработки update:", err);
  }

  return new Response("OK", { status: 200 });
}

export default {
  fetch: handleHttpRequest,
};