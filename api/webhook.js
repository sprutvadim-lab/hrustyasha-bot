import { WEBHOOK_SECRET } from "../config.js";
import { routeUpdate } from "../router.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(200).send("OK");
  }

  if (WEBHOOK_SECRET) {
    const headerSecret = req.headers["x-telegram-bot-api-secret-token"];
    if (headerSecret !== WEBHOOK_SECRET) {
      return res.status(403).send("Forbidden");
    }
  }

  try {
    await routeUpdate(req.body);
  } catch (err) {
    console.error("Ошибка обработки update:", err);
  }

  return res.status(200).send("OK");
}