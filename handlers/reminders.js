import {
  getReminderRecord,
  listReminderRecords,
  setReminderRecord,
} from "../services/sessionStore.js";
import { escapeHtml, sendMessage } from "../services/telegram.js";

// ТЕСТОВЫЙ РЕЖИМ: 10 сек и 60 сек.
// Для продакшена замени на:
// const ABANDONED_DELAY_MS = 10 * 1000; // 2 часа
// const REPEAT_ORDER_DELAY_MS = 30 * 1000; // 30 дней
const ABANDONED_DELAY_MS = 10 * 1000;
const REPEAT_ORDER_DELAY_MS = 60 * 1000;

export async function touchAbandonedOrder(chatId, userId, step, data = {}) {
  if (!chatId) return;
  const current = (await getReminderRecord(chatId, userId)) || {};
  await setReminderRecord(chatId, userId, {
    ...current,
    chatId,
    userId,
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
    ...current,
    chatId,
    userId,
    activeStep: null,
    activeData: null,
    abandonedSent: true,
  });
}

export async function scheduleRepeatOrderReminder(chatId, userId, orderInfo = {}) {
  if (!chatId) return;
  const current = (await getReminderRecord(chatId, userId)) || {};
  await setReminderRecord(chatId, userId, {
    ...current,
    chatId,
    userId,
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
  let sentCount = 0;

  for (const rec of records) {
    if (!rec || !rec.chatId) continue;

    // 1. Напоминание о незавершённом заказе
    if (
      rec.activeStep &&
      !rec.abandonedSent &&
      rec.lastActivityAt &&
      now - rec.lastActivityAt >= ABANDONED_DELAY_MS
    ) {
      try {
        await sendMessage(
          rec.chatId,
          "Заметили, что вы остановились на оформлении заказа 🐾\n\n" +
            "Если нужно помочь с выбором формата или расчётом доставки — просто напишите сюда или нажмите кнопку ниже.",
          { replyMarkup: repeatOrderKeyboard() }
        );
        await setReminderRecord(rec.chatId, rec.userId, {
          ...rec,
          abandonedSent: true,
        });
        sentCount += 1;
      } catch (err) {
        console.error("Ошибка отправки напоминания о прерванном заказе:", err);
      }
    }

    // 2. Напоминание о повторном заказе
    if (rec.repeatDueAt && !rec.repeatSent && now >= rec.repeatDueAt) {
      try {
        await sendMessage(
          rec.chatId,
          "Привет! Прошёл месяц с вашего заказа <b>«Хрустяша»</b> 🐾\n\n" +
            `Как хвостику зашёл хруст? Если запасы (${escapeHtml(rec.lastOrderSummary || "лакомств")}) подходят к концу — будем рады собрать новый заказ.`,
          { replyMarkup: repeatOrderKeyboard() }
        );
        await setReminderRecord(rec.chatId, rec.userId, {
          ...rec,
          repeatSent: true,
        });
        sentCount += 1;
      } catch (err) {
        console.error("Ошибка отправки напоминания о повторном заказе:", err);
      }
    }
  }

  return { checked: records.length, sent: sentCount };
}