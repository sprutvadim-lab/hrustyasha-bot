import {
  ADMIN_TG_URL,
  CITY_DELIVERY_PRICE,
  EMAIL,
  FORMATS,
  FREE_DELIVERY_FROM,
  MAX_URL,
  ORDER_STEPS,
  REQUISITES_TEXT,
  VK_URL,
} from "../config.js";
import {
  backMainKb,
  contactsKb,
  deliveryTypeKb,
  formatsKb,
  mainMenuKb,
} from "../keyboards.js";
import {
  clearSession,
  getSession,
  setSession,
} from "../services/sessionStore.js";
import {
  answerCallbackQuery,
  editMessageText,
  escapeHtml,
  sendMessage,
} from "../services/telegram.js";
import { handleCartCallback } from "./message.js";
import {
  clearAbandonedOrder,
  touchAbandonedOrder,
} from "./reminders.js";

const FREE_DELIVERY_THRESHOLD = Math.max(2500, Number(FREE_DELIVERY_FROM || 0));

function calcCityDeliveryRub(discountedSubtotalRub) {
  const subtotal = Number(discountedSubtotalRub) || 0;
  return subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : Number(CITY_DELIVERY_PRICE || 0);
}

export async function askDeliveryType(chatId, discountedSubtotal) {
  await sendMessage(
    chatId,
    `Сумма за товар к расчёту доставки: <b>${discountedSubtotal} ₽</b>.\n` +
      `Напоминание: доставка по городу бесплатна от <b>${FREE_DELIVERY_THRESHOLD.toLocaleString("ru-RU")} ₽</b>.\n\n` +
      "Выберите способ доставки:",
    { replyMarkup: deliveryTypeKb() }
  );
}

export async function handleCallbackQuery(callbackQuery) {
  const id = callbackQuery.id;
  const data = callbackQuery.data || "";
  const msg = callbackQuery.message;
  const chatId = msg?.chat?.id;
  const messageId = msg?.message_id;
  const userId = callbackQuery.from?.id;

  if (!chatId || !messageId) {
    await answerCallbackQuery(id);
    return;
  }

  if (data === "back_main") {
    await clearSession(chatId, userId);
    await clearAbandonedOrder(chatId, userId);
    await editMessageText(
      chatId,
      messageId,
      "Главное меню <b>«Хрустяша»</b> — выберите нужный раздел:",
      { replyMarkup: mainMenuKb() }
    );
    await answerCallbackQuery(id);
    return;
  }

  if (data === "menu_about") {
    const text =
      "<b>Почему выбирают «Хрустяшу»?</b>\n\n" +
      "• <b>Честный состав:</b> только 100% говяжье лёгкое без соли, сахара, красителей и консервантов.\n" +
      "• <b>Польза:</b> легкоусвояемый белок и железо, низкая калорийность.\n" +
      "• <b>Удобство:</b> пористое и хрупкое — подходит для дрессировки и не нагружает ЖКТ.\n" +
      "• <b>Хранение:</b> герметичный зип-пакет сохраняет свежесть и аромат без холодильника.";

    await editMessageText(chatId, messageId, text, { replyMarkup: backMainKb() });
    await answerCallbackQuery(id);
    return;
  }

  if (data === "menu_delivery") {
    const text =
      "<b>Доставка и оплата</b>\n\n" +
      `• <b>По городу:</b> курьером до двери (1–2 дня). Стоимость — ${CITY_DELIVERY_PRICE} ₽. ` +
      `Бесплатно при заказе от ${FREE_DELIVERY_THRESHOLD.toLocaleString("ru-RU")} ₽.\n` +
      "• <b>По России:</b> Почта России или СДЭК (2–7 дней). Стоимость рассчитывается по тарифам перевозчика.\n" +
      "• <b>Оплата:</b> при получении (наличными или картой) либо по безопасной ссылке.";

    await editMessageText(chatId, messageId, text, { replyMarkup: backMainKb() });
    await answerCallbackQuery(id);
    return;
  }

  if (data === "menu_faq") {
    const text =
      "<b>Частые вопросы</b>\n\n" +
      "<b>С какого возраста можно давать?</b>\n" +
      "С 3–4 месяцев, когда у щенка стабилизируется пищеварение.\n\n" +
      "<b>Это твёрдое? Собака не поранится?</b>\n" +
      "Нет, лёгкое сухое, хрупкое и пористое — легко разламывается руками на небольшие кусочки.\n\n" +
      "<b>Есть ли документы?</b>\n" +
      "Да, продукция имеет необходимые документы и декларацию о соответствии.\n\n" +
      "<b>Сколько хранится?</b>\n" +
      "В закрытом зип-пакете — до 18 месяцев в сухом прохладном месте.";

    await editMessageText(chatId, messageId, text, { replyMarkup: backMainKb() });
    await answerCallbackQuery(id);
    return;
  }

  if (data === "menu_contacts") {
    const text =
      "<b>Контакты и реквизиты</b>\n\n" +
      `• Telegram: ${escapeHtml(ADMIN_TG_URL)}\n` +
      `• MAX: ${escapeHtml(MAX_URL)}\n` +
      `• ВКонтакте: ${escapeHtml(VK_URL)}\n` +
      `• Почта: ${escapeHtml(EMAIL)}\n\n` +
      `${escapeHtml(REQUISITES_TEXT)}`;

    await editMessageText(chatId, messageId, text, {
      replyMarkup: contactsKb(),
      disableWebPagePreview: true,
    });
    await answerCallbackQuery(id);
    return;
  }

  if (data === "menu_formats") {
    await clearSession(chatId, userId);
    const text =
      "<b>Выберите удобный формат:</b>\n\n" +
      "• <b>МИНИ (100 г) — 249 ₽:</b> для мелких пород, как пробник или на прогулку.\n" +
      "• <b>СТАНДАРТ (300 г) — 690 ₽:</b> основной ходовой формат.\n" +
      "• <b>СЕМЕЙНЫЙ (500 г) — 1190 ₽:</b> выгодный формат для любимых хвостиков.\n" +
      "• <b>ПРОФИ (1000 г) — 1990 ₽:</b> для питомников и дрессировочных площадок.";

    await editMessageText(chatId, messageId, text, { replyMarkup: formatsKb() });
    await answerCallbackQuery(id);
    return;
  }

  if (data.startsWith("fmt_")) {
    const fmtKey = data.replace("fmt_", "");
    const item = FORMATS[fmtKey];
    if (!item) {
      await answerCallbackQuery(id, { text: "Формат не найден" });
      return;
    }

    const currentSession = await getSession(chatId, userId);
    const existingItems = Array.isArray(currentSession?.data?.items)
      ? currentSession.data.items
      : [];

    const nextData = {
      items: existingItems,
      pendingFormat: {
        key: fmtKey,
        title: item.title,
        unitPrice: item.price,
      },
      fmtTitle: item.title,
      unitPrice: item.price,
    };

    await setSession(chatId, userId, {
      step: ORDER_STEPS.WAITING_QTY,
      data: nextData,
    });
    await touchAbandonedOrder(chatId, userId, ORDER_STEPS.WAITING_QTY, nextData);

    await editMessageText(
      chatId,
      messageId,
      `Вы выбрали: <b>${escapeHtml(item.title)}</b> (${item.price} ₽)\n` +
        `${escapeHtml(item.desc)}\n\n` +
        "Сколько упаковок хотите заказать? Напишите число (например: <code>1</code> или <code>2</code>)."
    );
    await answerCallbackQuery(id);
    return;
  }

  const session = await getSession(chatId, userId);

  if (session.step === ORDER_STEPS.WAITING_PROMO && data === "promo_skip") {
    const subtotal = Number(session.data?.subtotal || 0);
    const nextData = {
      ...(session.data || {}),
      promoCode: "",
      discountRub: 0,
      discountedSubtotal: subtotal,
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
    await answerCallbackQuery(id);
    await askDeliveryType(chatId, subtotal);
    return;
  }

  if (session.step === ORDER_STEPS.WAITING_DELIVERY_TYPE && data.startsWith("del_")) {
    const sessionData = session.data || {};
    const discounted = Number(
      sessionData.discountedSubtotal ?? sessionData.subtotal ?? 0
    );
    let deliveryType = "Почта России";
    let deliveryRub = 0;
    let deliveryNote = "Доставка Почтой России: рассчитывается по тарифам перевозчика.";

    if (data === "del_city") {
      deliveryType = "Курьер по городу";
      deliveryRub = calcCityDeliveryRub(discounted);
      deliveryNote =
        deliveryRub === 0
          ? `Доставка по городу: <b>бесплатно</b> (заказ от ${FREE_DELIVERY_THRESHOLD.toLocaleString("ru-RU")} ₽).`
          : `Доставка по городу: <b>${deliveryRub} ₽</b>.`;
    } else if (data === "del_cdek") {
      deliveryType = "СДЭК";
      deliveryRub = 0;
      deliveryNote = "Доставка СДЭК: рассчитывается по тарифам перевозчика.";
    }

    const totalRub = discounted + deliveryRub;
    const nextData = {
      ...sessionData,
      deliveryType,
      deliveryRub,
      totalRub,
    };
    await setSession(chatId, userId, {
      step: ORDER_STEPS.WAITING_DELIVERY_DETAILS,
      data: nextData,
    });
    await touchAbandonedOrder(
      chatId,
      userId,
      ORDER_STEPS.WAITING_DELIVERY_DETAILS,
      nextData
    );

    const tariffSuffix = data === "del_city" ? "" : " + тариф доставки";
    await editMessageText(
      chatId,
      messageId,
      `${deliveryNote}\n` +
        `Предварительный итог: <b>${totalRub} ₽</b>${tariffSuffix}\n\n` +
        "Напишите город, улицу/адрес или номер пункта выдачи (ПВЗ):"
    );
    await answerCallbackQuery(id);
    return;
  }

  const handledByCart = await handleCartCallback(callbackQuery);
  await answerCallbackQuery(id);
  if (handledByCart) {
    return;
  }
}