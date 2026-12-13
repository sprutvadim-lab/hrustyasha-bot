import { runDueReminders } from "../handlers/reminders.js"; // проверь путь до reminders.js

export default async function handler(req, res) {
  try {
    await runDueReminders();
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("Cron error:", err);
    return res.status(500).json({ ok: false });
  }
}