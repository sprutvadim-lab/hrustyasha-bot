import { runDueReminders } from "../handlers/reminders.js";

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.authorization || "";
    if (authHeader !== `Bearer ${cronSecret}`) {
      return res.status(401).json({ error: "Unauthorized" });
    }
  }

  try {
    await runDueReminders();
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("Ошибка выполнения cron-задачи:", err);
    return res.status(500).json({ ok: false, error: "Internal Server Error" });
  }
}