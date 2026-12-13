import { runDueReminders } from "../handlers/reminders.js";

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.authorization || "";
    const querySecret = typeof req.query?.secret === "string" ? req.query.secret : "";
    const isValidBearer = authHeader === `Bearer ${cronSecret}`;
    const isValidQuery = querySecret && querySecret === cronSecret;

    if (!isValidBearer && !isValidQuery) {
      return res.status(401).json({ error: "Unauthorized" });
    }
  }

  try {
    const result = await runDueReminders();
    return res.status(200).json({
      ok: true,
      checked: result?.checked ?? 0,
      sent: result?.sent ?? 0,
    });
  } catch (err) {
    console.error("Ошибка выполнения cron-задачи:", err);
    return res.status(500).json({ ok: false, error: "Internal Server Error" });
  }
}