import {
  ADMIN_CHAT_ID,
  ADMIN_TG_URL,
  FORMATS,
  FREE_DELIVERY_FROM,
  ORDER_STEPS,
  PROMO_CODES,
} from "../config.js";
import {
  adminOrderStatusKb,
  mainMenuKb,
  orderConfirmKb,
  promoKb,
  qtyQuickKb,
} from "../keyboards.js";
import {
  acquireActionLock,
  clearSession,
  getSession,
  saveCustomerProfile,
  setSession,
  updateSessionData,
} from "../services/sessionStore.js";
import { escapeHtml, sendMessage } from "../services/telegram.js";
import { askDeliveryType } from "./callback_query.js";
import {
  clearAbandonedOrder,
  scheduleRepeatOrderReminder,
  touchAbandonedOrder,
} from "./reminders.js";

const FREE_DELIVERY_THRESHOLD = Math.max(2500, Number(FREE_DELIVERY_FROM || 0));

const DELIVERY_INFO_TEXT = `Стоимость доставки рассчитывается индивидуально. При заказе от ${FREE_DELIVERY_THRESHOLD.toLocaleString("ru-RU")} ₽ — доставка бесплатная.`;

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
    return { key: cleaned, ...FORMATS[cleaned] };
  }
  return null;
}

export function calculateSubtotal(items = []) {
  return items.reduce(
    (sum, item) => sum + Number(item.qty || 0) * Number(item.unitPrice || 0),
    0
  );
}

export function formatItemsSummary(items = []) {
  if (!items.length) return "Не указано";
  return items.map((item) => `${item.title} × ${item.qty} шт.`).join(", ");
}

function getUpsellHint(currentSubtotal) {
  const diff = FREE_DELIVERY_THRESHOLD - currentSubtotal;
  if (diff <= 0) {
    return "✅ Вы уже набрали на <b>бесплатную доставку</b>!";
  }

  const sortedFormats = Object.values(FORMATS).sort((a, b) => a.price - b.price);
  const recommended =
    sortedFormats.find((f) => f.price >= diff) ||
    sortedFormats[sortedFormats.length - 1];

  return (
    `💡 До бесплатной доставки не хватает <b>${diff} ₽</b>. ` +
    `Добавьте <b>${escapeHtml(recommended.title)}</b> (${recommended.price} ₽) — и доставка станет бесплатной!`
  );
}

function cartActionKeyboard() {
  return {
    inline_keyboard: [
      [{ text: "➕ Добавить ещё формат", callback_data: "cart_add_more" }],
      [{ text: "✅ Оформить заказ", callback_data: "cart_checkout" }],
    ],
  };
}

function formatPickerKeyboard() {
  const rows = Object.entries(FORMATS).map(([key, fmt]) => [
    {
      text: `${fmt.title} — ${fmt.price} ₽`,
      callback_data: `add_fmt_${key}`,
    },
  ]);
  return { inline_keyboard: rows };
}

export async function sendCartStatus(chatId, items) {
  const subtotal = calculateSubtotal(items);
  const lines = items.map(
    (item) =>
      `• ${escapeHtml(item.title)} — ${item.qty} шт. × ${item.unitPrice} ₽ = <b>${item.qty * item.unitPrice} ₽</b>`
  );

  const text =
    "<b>Ваш заказ:</b>\n" +
    `${lines.join("\n")}\n\n` +
    `Сумма за товар: <b>${subtotal} ₽</b>\n` +
    `${getUpsellHint(subtotal)}\n\n` +
    "Хотите добавить ещё формат (например, 300 г) или переходим к оформлению?";

  await sendMessage(chatId, text, { replyMarkup: cartActionKeyboard() });
}

export async function addFormatQuantityToSession(chatId, userId, session, qty) {
  const pending = session.data?.pendingFormat || {
    title: session.data?.fmtTitle || "Формат",
    unitPrice: Number(session.data?.unitPrice || 0),
  };

  const existingItems = Array.isArray(session.data?.items)
    ? [...session.data.items]
    : [];

  const sameIndex = existingItems.findIndex(
    (item) => item.title === pending.title
  );
  if (sameIndex >= 0) {
    existingItems[sameIndex] = {
      ...existingItems[sameIndex],
      qty: existingItems[sameIndex].qty + qty,
    };
  } else {
    existingItems.push({
      title: pending.title,
      unitPrice: Number(pending.unitPrice || 0),
      qty,
    });
  }

  const subtotal = calculateSubtotal(existingItems);
  const fmtTitleSummary = formatItemsSummary(existingItems);
  const updatedData = {
    items: existingItems,
    pendingFormat: null,
    qty: existingItems.reduce((acc, i) => acc + i.qty, 0),
    subtotal,
    fmtTitle: fmtTitleSummary,
  };

  await updateSessionData(chatId, userId, updatedData);
  await touchAbandonedOrder(chatId, userId, ORDER_STEPS.WAITING_QTY, updatedData);
  await sendCartStatus(chatId, existingItems);
}

export async function sendOrderPreviewCard(chatId, data = {}) {
  const fmtTitle =
    Array.isArray(data.items) && data.items.length
      ? formatItemsSummary(data.items)
      : data.fmtTitle || "Не указано";
  const subtotal = Number(data.subtotal || 0);
  const discountRub = Number(data.discountRub || 0);
  const promoDisplay = data.promoCode
    ? `${data.promoCode} (−${discountRub} ₽)`
    : "без промокода";
  const deliveryType = data.deliveryType || "Не указано";
  const deliveryDetails = data.deliveryDetails || "не указан";
  const deliveryRub = Number(data.deliveryRub || 0);
  const totalRub = Number(data.totalRub || 0);
  const contact = data.contact || "не указан";

  const deliveryCostLine =
    deliveryType === "Курьер по городу"
      ? deliveryRub === 0
        ? "бесплатно (0 ₽)"
        : `${deliveryRub} ₽`
      : "по тарифам перевозчика";

  const text =
    "<b>Проверьте данные заказа перед отправкой:</b>\n\n" +
    `• <b>Состав:</b> ${escapeHtml(fmtTitle)}\n` +
    `• <b>Товары:</b> ${subtotal} ₽ (${escapeHtml(promoDisplay)})\n` +
    `• <b>Доставка:</b> ${escapeHtml(deliveryType)} — ${deliveryCostLine}\n` +
    `• <b>Адрес / ПВЗ:</b> ${escapeHtml(deliveryDetails)}\n` +
    `• <b>Получатель:</b> ${escapeHtml(contact)}\n` +
    `• <b>Итого:</b> <b>${totalRub} ₽</b>${deliveryType === "Курьер по городу" ? "" : " + тариф доставки"}\n\n` +
    "Всё верно? Нажмите <b>«Подтвердить заказ»</b> или отредактируйте нужный блок:";

  await sendMessage(chatId, text, { replyMarkup: orderConfirmKb() });
}

export async function finalizeAndSubmitOrder(chatId, userId, fromUser, data = {}) {
  const fmtTitle =
    Array.isArray(data.items) && data.items.length
      ? formatItemsSummary(data.items)
      : data.fmtTitle || "Не указано";
  const qty = Number(data.qty || 0);

  if (!qty || fmtTitle === "Не указано") {
    await sendMessage(
      chatId,
      "Этот заказ уже отправлен или корзина пуста. Выберите формат в меню:",
      { replyMarkup: mainMenuKb() }
    );
    return;
  }

  // Защита от повторной отправки при случайном двойном клике
  const lockOk = await acquireActionLock(`submit_order:${chatId}:${userId}`, 25);
  if (!lockOk) {
    return;
  }

  await clearSession(chatId, userId);
  await clearAbandonedOrder(chatId, userId);

  const createdAt = formatMoscowDateTime(new Date());
  const tgUser = formatTgUser(fromUser);
  const deliveryType = data.deliveryType || "Не указано";
  const deliveryDetails = data.deliveryDetails || "";
  const deliveryFull = deliveryDetails
    ? `${deliveryType} (${deliveryDetails})`
    : deliveryType;
  const promoDisplay = data.promoCode || "—";
  const subtotal = Number(data.subtotal || 0);
  const discountRub = Number(data.discountRub || 0);
  const deliveryRub = Number(data.deliveryRub || 0);
  const totalRub = Number(data.totalRub || 0);
  const contact = data.contact || "Не указан";

  const deliveryNote =
    deliveryType === "Курьер по городу"
      ? deliveryRub === 0
        ? " (доставка бесплатно)"
        : ` (включая курьера ${deliveryRub} ₽)`
      : " (стоимость доставки рассчитывается индивидуально)";

  // Сохраняем данные клиента в Redis для повторных заказов
  await saveCustomerProfile(userId, {
    deliveryType,
    deliveryDetails,
    contact,
  });

  await scheduleRepeatOrderReminder(chatId, userId, { fmtTitle });

  const orderSummary =
    "<b>Новая заявка с бота «Хрустяша»</b>\n\n" +
    `• Дата и время: <b>${escapeHtml(createdAt)}</b>\n` +
    `• Состав заказа: <b>${escapeHtml(fmtTitle)}</b>\n` +
    `• Всего упаковок: <b>${qty} шт.</b>\n` +
    `• Сумма за товар: <b>${subtotal} ₽</b>\n` +
    `• Промокод: <b>${escapeHtml(promoDisplay)}</b> (скидка ${discountRub} ₽)\n` +
    `• Доставка: ${escapeHtml(deliveryFull)}\n` +
    `• Итого: <b>${totalRub} ₽</b>${deliveryNote}\n` +
    `• Клиент: ${escapeHtml(contact)} (${escapeHtml(tgUser)})`;

  if (ADMIN_CHAT_ID) {
    try {
      await sendMessage(ADMIN_CHAT_ID, orderSummary, {
        replyMarkup: adminOrderStatusKb(""),
      });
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

async function handleStart(chatId, userId, startParam = "") {
  await clearAbandonedOrder(chatId, userId);
  await clearSession(chatId, userId);

  const selectedFormat = resolveStartFormat(startParam);
  if (selectedFormat) {
    const startData = {
      items: [],
      pendingFormat: {
        key: selectedFormat.key,
        title: selectedFormat.title,
        unitPrice: selectedFormat.price,
      },
      fmtTitle: selectedFormat.title,
      unitPrice: selectedFormat.price,
    };

    await setSession(chatId, userId, {
      step: ORDER_STEPS.WAITING_QTY,
      data: startData,
    });
    await touchAbandonedOrder(chatId, userId, ORDER_STEPS.WAITING_QTY, startData);

    await sendMessage(
      chatId,
      "Привет! Это бот бренда <b>«Хрустяша»</b> 🐾\n\n" +
        `Вы уже выбрали формат: <b>${escapeHtml(selectedFormat.title)}</b> — <b>${selectedFormat.price} ₽</b> за шт.\n` +
        `${escapeHtml(DELIVERY_INFO_TEXT)}\n\n` +
        "Выберите количество ниже или напишите своё число (от 1 до 100):",
      { replyMarkup: qtyQuickKb() }
    );
    return;
  }

  const text =
    "Привет! Это бот бренда <b>«Хрустяша»</b> 🐾\n\n" +
    "Настоящая польза в каждом кусочке: 100% натуральное сушёное лёгкое говяжье " +
    "для собак. Бережная сушка, честный состав, без соли, сахара и консервантов.\n" +
    `${escapeHtml(DELIVERY_INFO_TEXT)}\n\n` +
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
    await sendMessage(
      chatId,
      "Выберите количество кнопкой ниже или введите число от 1 до 100:",
      { replyMarkup: qtyQuickKb() }
    );
    return;
  }

  await addFormatQuantityToSession(chatId, userId, session, qty);
}

export async function proceedToPromoStep(chatId, userId, sessionData) {
  const items = Array.isArray(sessionData?.items) ? sessionData.items : [];
  const subtotal =
    items.length > 0 ? calculateSubtotal(items) : Number(sessionData?.subtotal || 0);
  const fmtTitle =
    items.length > 0 ? formatItemsSummary(items) : sessionData?.fmtTitle || "Не указано";
  const totalQty =
    items.length > 0
      ? items.reduce((acc, i) => acc + Number(i.qty || 0), 0)
      : Number(sessionData?.qty || 0);

  const nextData = {
    ...sessionData,
    items,
    qty: totalQty,
    subtotal,
    fmtTitle,
  };

  await setSession(chatId, userId, {
    step: ORDER_STEPS.WAITING_PROMO,
    data: nextData,
  });
  await touchAbandonedOrder(chatId, userId, ORDER_STEPS.WAITING_PROMO, nextData);

  await sendMessage(
    chatId,
    `Итого за товары (${escapeHtml(fmtTitle)}): <b>${subtotal} ₽</b>.\n` +
      `${escapeHtml(DELIVERY_INFO_TEXT)}\n\n` +
      "Если у вас есть промокод — напишите его сейчас. Либо нажмите кнопку ниже:",
    { replyMarkup: promoKb() }
  );
}

async function handleWaitingPromo(message, session) {
  const chatId = message.chat.id;
  const userId = message.from?.id;
  const code = (message.text || "").trim().toUpperCase();
  const subtotal = Number(session.data?.subtotal || 0);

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

    await setSession(chatId, userId, {
      step: ORDER_STEPS.WAITING_DELIVERY_TYPE,
      data: nextData,
    });
    await touchAbandonedOrder(
      chatId,
      userId,
      ORDER_STEPS.WAITING_DELIVERY_TYPE,
      nextData
    );

    await sendMessage(
      chatId,
      `Промокод <b>${escapeHtml(code)}</b> применён (−${pct}%, скидка <b>${discountRub} ₽</b>). ` +
        `Новая сумма за товар: <b>${discountedSubtotal} ₽</b>.`
    );
    await askDeliveryType(chatId, discountedSubtotal);
  } else {
    await touchAbandonedOrder(
      chatId,
      userId,
      ORDER_STEPS.WAITING_PROMO,
      session.data || {}
    );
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

  const nextData = { ...(session.data || {}), deliveryDetails: details };
  await setSession(chatId, userId, {
    step: ORDER_STEPS.WAITING_CONTACT,
    data: nextData,
  });
  await touchAbandonedOrder(chatId, userId, ORDER_STEPS.WAITING_CONTACT, nextData);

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

  const nextData = {
    ...(session.data || {}),
    contact,
  };

  await setSession(chatId, userId, {
    step: ORDER_STEPS.WAITING_CONFIRM,
    data: nextData,
  });
  await touchAbandonedOrder(chatId, userId, ORDER_STEPS.WAITING_CONFIRM, nextData);

  await sendOrderPreviewCard(chatId, nextData);
}

export async function handleCartCallback(callbackQuery) {
  const data = callbackQuery?.data || "";
  const chatId = callbackQuery?.message?.chat?.id;
  const userId = callbackQuery?.from?.id;
  if (!chatId || !userId) return false;

  const session = await getSession(chatId, userId);

  if (data === "cart_add_more") {
    await touchAbandonedOrder(
      chatId,
      userId,
      ORDER_STEPS.WAITING_QTY,
      session.data || {}
    );
    await sendMessage(
      chatId,
      "Выберите формат, который хотите добавить к заказу:",
      { replyMarkup: formatPickerKeyboard() }
    );
    return true;
  }

  if (data.startsWith("add_fmt_")) {
    const fmtKey = data.replace("add_fmt_", "");
    const fmt = FORMATS[fmtKey];
    if (!fmt) return true;

    const nextData = {
      ...(session.data || {}),
      pendingFormat: {
        key: fmtKey,
        title: fmt.title,
        unitPrice: fmt.price,
      },
    };

    await setSession(chatId, userId, {
      step: ORDER_STEPS.WAITING_QTY,
      data: nextData,
    });
    await touchAbandonedOrder(chatId, userId, ORDER_STEPS.WAITING_QTY, nextData);

    await sendMessage(
      chatId,
      `Выбрали <b>${escapeHtml(fmt.title)}</b> (${fmt.price} ₽ за шт.).\n` +
        "Выберите количество ниже или напишите своё число (от 1 до 100):",
      { replyMarkup: qtyQuickKb() }
    );
    return true;
  }

  if (data === "cart_checkout") {
    await proceedToPromoStep(chatId, userId, session.data || {});
    return true;
  }

  return false;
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
    case ORDER_STEPS.WAITING_CONFIRM:
      await sendMessage(
        chatId,
        "Нажмите кнопку <b>«✅ Подтвердить заказ»</b> под карточкой выше или выберите, что хотите изменить:",
        { replyMarkup: orderConfirmKb() }
      );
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