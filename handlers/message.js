import {
  ADMIN_CHAT_ID,
  ADMIN_TG_URL,
  CITY_DELIVERY_PRICE,
  FORMATS,
  FREE_DELIVERY_FROM,
  ORDER_STEPS,
  PROMO_CODES,
} from "../config.js";
import { mainMenuKb, promoKb } from "../keyboards.js";
import {
  clearSession,
  getSession,
  updateSessionData,
} from "../services/sessionStore.js";
import { escapeHtml, sendMessage } from "../services/telegram.js";
import { askDeliveryType } from "./callback_query.js";

const DELIVERY_RND_RULE = `Бесплатная доставка по Ростову от ${FREE_DELIVERY_FROM.toLocaleString("ru-RU")} ₽ (до этой суммы — ${CITY_DELIVERY_PRICE} ₽)`;

function formatMoscowDateTime(date = new Date()) {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
  return parts.replace(",", "");
}

function formatTgUser(from) {
  if (!from) return "Неизвестный пользователь";
  if (from.username) return `@${from.username}`;
  return `ID ${from.id}`;
}

function resolveStartFormat(rawParam) {
  const cleaned = String(rawParam || "").trim().replace(/^fmt_/i, "");
  if (Object.prototype.hasOwnProperty.call(FORMATS, cleaned)) {
    return FORMATS[cleaned];
  }
  return null;
}

async function handleStart(chatId, userId, startParam = "") {
  await clearSession(chatId, userId);

  const selectedFormat = resolveStartFormat(startParam);
  if (selectedFormat) {
    const { setSession } = await import("../services/sessionStore.js");
    await setSession(chatId, userId, {
      step: ORDER_STEPS.WAITING_QTY,
      data: {
        fmtTitle: selectedFormat.title,
        unitPrice: selectedFormat.price,
      },
    });

    await sendMessage(
      chatId,
      "Привет! Это бот бренда <b>«Хрустяша»</b> 🐾\n\n" +
        `Вы уже выбрали формат: <b>${escapeHtml(selectedFormat.title)}</b> — <b>${selectedFormat.price} ₽</b> за шт.\n` +
        `${escapeHtml(DELIVERY_RND_RULE)}.\n\n` +
        "Сколько упаковок хотите заказать? Введите число от 1 до 100:"
    );
    return;
  }

  const text =
    "Привет! Это бот бренда <b>«Хрустяша»</b> 🐾\n\n" +
    "Настоящая польза в каждом кусочке: 100% натуральное сушёное лёгкое говяжье " +
    "для собак. Бережная сушка, честный состав, без соли, сахара и консервантов.\n" +
    `${escapeHtml(DELIVERY_RND_RULE)}.\n\n` +
    "Выберите, с чего начнём:";

  await sendMessage(chatId, text, { replyMarkup: mainMenuKb() });
}

async function handleOrdersCommand(chatId) {
  await sendMessage(
    chatId,
    "Заявки отправляются напрямую в чат администратора."
  );
}

async function handleWaitingQty(message, session) {
  const chatId = message.chat.id;
  const userId = message.from?.id;
  const raw = (message.text || "").trim();
  const qty = Number(raw);

  if (!/^\d+$/.test(raw) || qty < 1 || qty > 100) {
    await sendMessage(chatId, "Пожалуйста, введите количество упаковок числом от 1 до 100.");
    return;
  }

  const unitPrice = Number(session.data.unitPrice || 0);
  const subtotal = qty * unitPrice;

  await updateSessionData(chatId, userId, { qty, subtotal });
  const updated = await getSession(chatId, userId);
  await sendMessage(
    chatId,
    `Сумма за товар: <b>${subtotal} ₽</b> (${qty} шт. × ${unitPrice} ₽).\n` +
      `${escapeHtml(DELIVERY_RND_RULE)}.\n\n` +
      "Если у вас есть промокод — напишите его сейчас. Либо нажмите кнопку ниже:",
    { replyMarkup: promoKb() }
  );

  const { setSession } = await import("../services/sessionStore.js");
  await setSession(chatId, userId, {
    step: ORDER_STEPS.WAITING_PROMO,
    data: updated.data,
  });
}

async function handleWaitingPromo(message, session) {
  const chatId = message.chat.id;
  const userId = message.from?.id;
  const code = (message.text || "").trim().toUpperCase();
  const subtotal = Number(session.data.subtotal || 0);

  if (Object.prototype.hasOwnProperty.call(PROMO_CODES, code)) {
    const pct = PROMO_CODES[code];
    const discountRub = Math.round((subtotal * pct) / 100);
    const discountedSubtotal = Math.max(0, subtotal - discountRub);

    const nextData = {
      ...session.data,
      promoCode: code,
      discountRub,
      discountedSubtotal,
    };

    const { setSession } = await import("../services/sessionStore.js");
    await setSession(chatId, userId, {
      step: ORDER_STEPS.WAITING_DELIVERY_TYPE,
      data: nextData,
    });

    await sendMessage(
      chatId,
      `Промокод <b>${escapeHtml(code)}</b> применён (−${pct}%, скидка <b>${discountRub} ₽</b>). ` +
        `Новая сумма за товар: <b>${discountedSubtotal} ₽</b>.`
    );
    await askDeliveryType(chatId, discountedSubtotal);
  } else {
    await sendMessage(
      chatId,
      "Такого промокода нет. Проверьте написание или нажмите «Продолжить без промокода»:",
      { replyMarkup: promoKb() }
    );
  }
}

async function handleWaitingDeliveryDetails(message, session) {
  const chatId = message.chat.id;
  const userId = message.from?.id;
  const details = (message.text || "").trim();

  if (details.length < 3) {
    await sendMessage(chatId, "Укажите, пожалуйста, город и адрес или ПВЗ.");
    return;
  }

  const { setSession } = await import("../services/sessionStore.js");
  await setSession(chatId, userId, {
    step: ORDER_STEPS.WAITING_CONTACT,
    data: { ...session.data, deliveryDetails: details },
  });

  await sendMessage(
    chatId,
    "Как к вам обращаться и где удобнее подтвердить заказ (имя, телефон или мессенджер)?"
  );
}

async function handleWaitingContact(message, session) {
  const chatId = message.chat.id;
  const userId = message.from?.id;
  const contact = (message.text || "").trim();

  if (contact.length < 2) {
    await sendMessage(chatId, "Напишите, пожалуйста, имя и контакт для связи.");
    return;
  }

  const data = session.data || {};
  await clearSession(chatId, userId);

  const createdAt = formatMoscowDateTime(new Date());
  const tgUser = formatTgUser(message.from);
  const deliveryType = data.deliveryType || "Не указано";
  const deliveryDetails = data.deliveryDetails || "";
  const deliveryFull = deliveryDetails
    ? `${deliveryType} (${deliveryDetails})`
    : deliveryType;
  const promoDisplay = data.promoCode || "—";
  const fmtTitle = data.fmtTitle || "Не указано";
  const qty = Number(data.qty || 0);
  const subtotal = Number(data.subtotal || 0);
  const discountRub = Number(data.discountRub || 0);
  const deliveryRub = Number(data.deliveryRub || 0);
  const totalRub = Number(data.totalRub || 0);
  const deliveryNote =
    deliveryType === "Курьер по городу" ? "" : " (+ тариф доставки)";

  const orderSummary =
    "<b>Новая заявка с бота «Хрустяша»</b>\n\n" +
    `• Дата и время: <b>${escapeHtml(createdAt)}</b>\n` +
    `• Формат: <b>${escapeHtml(fmtTitle)}</b>\n` +
    `• Количество: <b>${qty} шт.</b>\n` +
    `• Сумма за товар: <b>${subtotal} ₽</b>\n` +
    `• Промокод: <b>${escapeHtml(promoDisplay)}</b> (скидка ${discountRub} ₽)\n` +
    `• Доставка: ${escapeHtml(deliveryFull)} — <b>${deliveryRub} ₽</b>\n` +
    `• Итого: <b>${totalRub} ₽</b>${deliveryNote}\n` +
    `• Клиент: ${escapeHtml(contact)} (${escapeHtml(tgUser)})`;

  if (ADMIN_CHAT_ID) {
    try {
      await sendMessage(ADMIN_CHAT_ID, orderSummary);
    } catch (err) {
      console.error("Ошибка при отправке заказа в админ-чат:", err);
    }
  } else {
    console.warn("ADMIN_CHAT_ID не задан — заявка не отправлена в админ-чат.");
  }

  await sendMessage(
    chatId,
    "Спасибо! Заявка записана и передана — мы свяжемся с вами для подтверждения заказа.\n\n" +
      `Если нужно написать напрямую: ${escapeHtml(ADMIN_TG_URL)}`,
    {
      replyMarkup: mainMenuKb(),
      disableWebPagePreview: true,
    }
  );
}

export async function handleMessage(message) {
  const chatId = message.chat?.id;
  const userId = message.from?.id;
  const text = (message.text || "").trim();

  if (!chatId) return;

  if (text === "/start" || text.startsWith("/start ")) {
    const startParam = text.replace(/^\/start\s*/i, "").trim();
    await handleStart(chatId, userId, startParam);
    return;
  }

  if (text === "/orders" || text.startsWith("/orders ")) {
    await handleOrdersCommand(chatId);
    return;
  }

  const session = await getSession(chatId, userId);

  switch (session.step) {
    case ORDER_STEPS.WAITING_QTY:
      await handleWaitingQty(message, session);
      break;
    case ORDER_STEPS.WAITING_PROMO:
      await handleWaitingPromo(message, session);
      break;
    case ORDER_STEPS.WAITING_DELIVERY_DETAILS:
      await handleWaitingDeliveryDetails(message, session);
      break;
    case ORDER_STEPS.WAITING_CONTACT:
      await handleWaitingContact(message, session);
      break;
    default:
      await sendMessage(
        chatId,
        "Выберите раздел в меню ниже или нажмите /start:",
        { replyMarkup: mainMenuKb() }
      );
      break;
  }
}