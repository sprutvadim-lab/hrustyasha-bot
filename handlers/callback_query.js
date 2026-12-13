import {
  ADMIN_TG_URL,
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

const FREE_DELIVERY_THRESHOLD = Math.max(2500, Number(FREE_DELIVERY_FROM || 0));

export async function askDeliveryType(chatId, discountedSubtotal) {
  const freeNote =
    discountedSubtotal >= FREE_DELIVERY_THRESHOLD
      ? `✅ Ваш заказ от <b>${FREE_DELIVERY_THRESHOLD.toLocaleString("ru-RU")} ₽</b> — доставка бесплатная.`
      : `Стоимость доставки рассчитывается индивидуально (бесплатно при заказе от <b>${FREE_DELIVERY_THRESHOLD.toLocaleString("ru-RU")} ₽</b>).`;

  await sendMessage(
    chatId,
    `Сумма за товар: <b>${discountedSubtotal} ₽</b>.\n` +
      `${freeNote}\n\n` +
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
      "• <b>Стоимость доставки:</b> рассчитывается индивидуально в зависимости от города и способа получения.\n" +
      `• <b>Бесплатная доставка:</b> при заказе от <b>${FREE_DELIVERY_THRESHOLD.toLocaleString("ru-RU")} ₽</b>.\n` +
      "• <b>Способы получения:</b> по городу, СДЭК, Почта России или самовывоз по договорённости.\n" +
      "• <b>Оплата:</b> при получении или по безопасной ссылке после подтверждения заказа.";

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

    const session = await getSession(chatId, userId);
    await setSession(chatId, userId, {
      step: ORDER_STEPS.WAITING_QTY,
      data: {
        items: Array.isArray(session.data?.items) ? session.data.items : [],
        pendingFormat: {
          key: fmtKey,
          title: item.title,
          unitPrice: item.price,
        },
        fmtTitle: item.title,
        unitPrice: item.price,
      },
    });

    await editMessageText(
      chatId,
      messageId,
      `Вы выбрали: <b>${escapeHtml(item.title)}</b> (${item.price} ₽)\n` +
        `${escapeHtml(item.desc)}\n\n` +
        "Сколько упаковок этого формата хотите добавить? Напишите число (например: <code>1</code> или <code>2</code>)."
    );
    await answerCallbackQuery(id);
    return;
  }

  const handledCart = await handleCartCallback(callbackQuery);
  if (handledCart) {
    await answerCallbackQuery(id);
    return;
  }

  const session = await getSession(chatId, userId);

  if (session.step === ORDER_STEPS.WAITING_PROMO && data === "promo_skip") {
    const subtotal = Number(session.data.subtotal || 0);
    await setSession(chatId, userId, {
      step: ORDER_STEPS.WAITING_DELIVERY_TYPE,
      data: {
        ...session.data,
        promoCode: "",
        discountRub: 0,
        discountedSubtotal: subtotal,
      },
    });
    await answerCallbackQuery(id);
    await askDeliveryType(chatId, subtotal);
    return;
  }

  if (session.step === ORDER_STEPS.WAITING_DELIVERY_TYPE && data.startsWith("del_")) {
    const discounted = Number(
      session.data.discountedSubtotal ?? session.data.subtotal ?? 0
    );
    let deliveryType = "Почта России";
    let deliveryRub = 0;
    let deliveryNote =
      "Доставка Почтой России: стоимость рассчитывается индивидуально.";

    if (data === "del_city") {
      deliveryType = "Курьер / доставка по городу";
      deliveryRub = 0;
      deliveryNote =
        discounted >= FREE_DELIVERY_THRESHOLD
          ? `Доставка по городу: <b>бесплатно</b> (заказ от ${FREE_DELIVERY_THRESHOLD.toLocaleString("ru-RU")} ₽).`
          : "Доставка по городу Ростову-на-Дону: <b>стоимость рассчитывается индивидуально</b> (бесплатно от 2 500 ₽).";
    } else if (data === "del_cdek") {
      deliveryType = "СДЭК";
      deliveryRub = 0;
      deliveryNote = "Доставка СДЭК: стоимость рассчитывается индивидуально.";
    }

    const totalRub = discounted + deliveryRub;
    await setSession(chatId, userId, {
      step: ORDER_STEPS.WAITING_DELIVERY_DETAILS,
      data: {
        ...session.data,
        deliveryType,
        deliveryRub,
        totalRub,
      },
    });

    const deliverySuffix =
      deliveryRub === 0 && discounted >= FREE_DELIVERY_THRESHOLD
        ? " (доставка бесплатно)"
        : " + расчёт доставки";

    await editMessageText(
      chatId,
      messageId,
      `${deliveryNote}\n` +
        `Сумма заказа: <b>${totalRub} ₽</b>${deliverySuffix}\n\n` +
        "Напишите город, улицу/адрес или номер пункта выдачи (ПВЗ):"
    );
    await answerCallbackQuery(id);
    return;
  }

  await answerCallbackQuery(id);
}