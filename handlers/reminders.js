import {
  getReminderRecord,
  getSession,
  listReminderRecords,
  setReminderRecord,
} from "../services/sessionStore.js";
import { escapeHtml, sendMessage } from "../services/telegram.js";

const ABANDONED_DELAY_MS = 2 * 60 * 60 * 1000; // Напомнить о прерванном заказе через 2 часа
const REPEAT_ORDER_DELAY_MS = 30 * 24 * 60 * 60 * 1000; // Напомнить о повторе через 30 дней

export async function touchAbandonedOrder(chatId, userId, step, data = {}) {
  if (!chatId) return;
  await setReminderRecord(chatId, userId, {
    activeStep: step,
    activeData: data,
    lastActivityAt: Date.now(),
    abandonedSent: false,
  });
}

export async function clearAbandonedOrder(chatId, userId) {
  if (!chatId) return;
  const current = await getReminderRecord(chatId, userId);
  if (!current) return;
  await setReminderRecord(chatId, userId, {
    activeStep: null,
    activeData: null,
    abandonedSent: true,
  });
}

export async function scheduleRepeatOrderReminder(chatId, userId, orderInfo = {}) {
  if (!chatId) return;
  await setReminderRecord(chatId, userId, {
    activeStep: null,
    activeData: null,
    abandonedSent: true,
    repeatDueAt: Date.now() + REPEAT_ORDER_DELAY_MS,
    repeatSent: false,
    lastOrderSummary: orderInfo.fmtTitle || "лакомства «Хрустяша»",
  });
}

function repeatOrderKeyboard() {
  return {
    inline_keyboard: [
      [{ text: "🐾 Повторить заказ", callback_data: "menu_formats" }],
      [{ text: "📋 В главное меню", callback_data: "back_main" }],
    ],
  };
}

export async function runDueReminders() {
  const now = Date.now();
  const records = await listReminderRecords();

  for (const rec of records) {
    // 1. Напоминание о незавершённом заказе (один раз через 2 часа)
    if (
      rec.activeStep &&
      !rec.abandonedSent &&
      rec.lastActivityAt &&
      now - rec.lastActivityAt >= ABANDONED_DELAY_MS
    ) {
      try {
        const session = await getSession(rec.chatId, rec.userId);
        if (session && session.step) {
          await sendMessage(
            rec.chatId,
            "Заметили, что вы остановились на оформлении заказа 🐾\n\n" +
              "Если нужно помочь с выбором формата или расчётом доставки — просто напишите сюда или нажмите кнопку ниже.",
            { replyMarkup: repeatOrderKeyboard() }
          );
        }
      } catch (err) {
        console.error("Ошибка отправки напоминания о прерванном заказе:", err);
      } finally {
        await setReminderRecord(rec.chatId, rec.userId, { abandonedSent: true });
      }
    }

    // 2. Деликатное напоминание через месяц после заказа
    if (rec.repeatDueAt && !rec.repeatSent && now >= rec.repeatDueAt) {
      try {
        await sendMessage(
          rec.chatId,
          "Привет! Прошёл месяц с вашего заказа <b>«Хрустяша»</b> 🐾\n\n" +
            `Как хвостику зашёл хруст? Если запасы (${escapeHtml(rec.lastOrderSummary || "лакомств")}) подходят к концу — будем рады собрать новый заказ.`,
          { replyMarkup: repeatOrderKeyboard() }
        );
      } catch (err) {
        console.error("Ошибка отправки напоминания через месяц:", err);
      } finally {
        await setReminderRecord(rec.chatId, rec.userId, { repeatSent: true });
      }
    }
  }
}