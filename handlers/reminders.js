import {
  acquireActionLock,
  getReminderRecord,
  listReminderRecords,
  setReminderRecord,
} from "../services/sessionStore.js";
import { escapeHtml, sendMessage } from "../services/telegram.js";

const ABANDONED_DELAY_MS = 2 * 60 * 60 * 1000; // 2 часа
const REPEAT_ORDER_DELAY_MS = 30 * 24 * 60 * 60 * 1000; // 30 дней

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

    // 1. Напоминание о незавершённом заказе (один раз через 2 часа)
    if (
      rec.activeStep &&
      !rec.abandonedSent &&
      rec.lastActivityAt &&
      now - rec.lastActivityAt >= ABANDONED_DELAY_MS
    ) {
      const lockKey = `rem_abandoned:${rec.chatId}:${rec.lastActivityAt}`;
      const locked = await acquireActionLock(lockKey, 120);
      if (!locked) continue;

      const fresh = await getReminderRecord(rec.chatId, rec.userId);
      if (!fresh || fresh.abandonedSent || !fresh.activeStep) continue;

      try {
        await sendMessage(
          rec.chatId,
          "Заметили, что вы остановились на оформлении заказа 🐾\n\n" +
            "Если нужно помочь с выбором формата или расчётом доставки — просто напишите сюда или нажмите кнопку ниже.",
          { replyMarkup: repeatOrderKeyboard() }
        );
        await setReminderRecord(rec.chatId, rec.userId, {
          ...fresh,
          abandonedSent: true,
        });
        sentCount += 1;
      } catch (err) {
        console.error("Ошибка отправки напоминания о прерванном заказе:", err);
      }
    }

    // 2. Деликатное напоминание через 30 дней после заказа
    if (rec.repeatDueAt && !rec.repeatSent && now >= rec.repeatDueAt) {
      const lockKey = `rem_repeat:${rec.chatId}:${rec.repeatDueAt}`;
      const locked = await acquireActionLock(lockKey, 120);
      if (!locked) continue;

      const fresh = await getReminderRecord(rec.chatId, rec.userId);
      if (!fresh || fresh.repeatSent) continue;

      try {
        await sendMessage(
          rec.chatId,
          "Привет! Прошёл месяц с вашего заказа <b>«Хрустяша»</b> 🐾\n\n" +
            `Как хвостику зашёл хруст? Если запасы (${escapeHtml(fresh.lastOrderSummary || "лакомств")}) подходят к концу — будем рады собрать новый заказ.`,
          { replyMarkup: repeatOrderKeyboard() }
        );
        await setReminderRecord(rec.chatId, rec.userId, {
          ...fresh,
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