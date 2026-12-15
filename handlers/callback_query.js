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
  adminOrderStatusKb,
  backMainKb,
  contactsKb,
  deliveryTypeKb,
  formatsKb,
  mainMenuKb,
  qtyQuickKb,
  savedProfileKb,
} from "../keyboards.js";
import {
  clearSession,
  getCustomerProfile,
  getSession,
  setSession,
} from "../services/sessionStore.js";
import {
  answerCallbackQuery,
  editMessageText,
  escapeHtml,
  sendMessage,
} from "../services/telegram.js";
import {
  addFormatQuantityToSession,
  finalizeAndSubmitOrder,
  handleCartCallback,
  sendOrderPreviewCard,
} from "./message.js";
import {
  clearAbandonedOrder,
  touchAbandonedOrder,
} from "./reminders.js";

const FREE_DELIVERY_THRESHOLD = Math.max(2500, Number(FREE_DELIVERY_FROM || 0));

export function calcCityDeliveryRub(discountedSubtotalRub) {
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

function getDeliveryPromptText(deliveryCode) {
  if (deliveryCode === "del_city") {
    return (
      "Укажите <b>район, улицу/дом и удобный интервал времени</b> для курьера по городу:\n" +
      "<i>Например: Центр, ул. Садовая 15, кв. 4, сегодня с 18:00 до 21:00</i>"
    );
  }
  if (deliveryCode === "del_cdek") {
    return (
      "Для отправки <b>СДЭК</b> укажите одним сообщением:\n" +
      "• <b>Город и адрес / номер ПВЗ СДЭК</b>\n" +
      "• <b>ФИО получателя</b> (полностью)\n" +
      "• <b>Номер телефона</b> для СДЭК"
    );
  }
  return (
    "Для отправки <b>Почтой России</b> укажите одним сообщением:\n" +
    "• <b>Индекс, город и полный адрес</b>\n" +
    "• <b>ФИО получателя</b> (полностью)\n" +
    "• <b>Номер телефона</b>"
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

  // Статусы заказов в админ-чате
  if (data.startsWith("adm_status_")) {
    const statusKey = data.replace("adm_status_", "");
    const statusMap = {
      work: "🛠 Взято в работу",
      sent: "📦 Отправлено клиенту",
      done: "✅ Заказ закрыт",
    };
    const label = statusMap[statusKey];
    if (!label) {
      await answerCallbackQuery(id);
      return;
    }

    const managerName = callbackQuery.from?.username
      ? `@${callbackQuery.from.username}`
      : callbackQuery.from?.first_name || "Менеджер";

    const originalText = msg.text || "";
    const cleanedLines = originalText
      .split("\n")
      .filter((line) => !line.startsWith("📌 Статус:"));
    const updatedText = `${escapeHtml(cleanedLines.join("\n"))}\n\n<b>📌 Статус: ${escapeHtml(label)}</b> (${escapeHtml(managerName)})`;

    await editMessageText(chatId, messageId, updatedText, {
      replyMarkup: adminOrderStatusKb(statusKey),
    });
    await answerCallbackQuery(id, { text: `Статус: ${label}` });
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
        "Выберите количество ниже или напишите своё число (от 1 до 100):",
      { replyMarkup: qtyQuickKb() }
    );
    await answerCallbackQuery(id);
    return;
  }

  const session = await getSession(chatId, userId);

  // Быстрый выбор количества кнопками 1 / 2 / 3 / 5 шт.
  if (session.step === ORDER_STEPS.WAITING_QTY && data.startsWith("qty_")) {
    const qty = Number(data.replace("qty_", ""));
    if (qty >= 1 && qty <= 100) {
      await answerCallbackQuery(id);
      await addFormatQuantityToSession(chatId, userId, session, qty);
      return;
    }
  }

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
          : `Доставка по городу: <b>${deliveryRub} ₽</b> (бесплатно от ${FREE_DELIVERY_THRESHOLD.toLocaleString("ru-RU")} ₽).`;
    } else if (data === "del_cdek") {
      deliveryType = "СДЭК";
      deliveryRub = 0;
      deliveryNote = "Доставка СДЭК: рассчитывается по тарифам перевозчика.";
    }

    const totalRub = discounted + deliveryRub;
    const nextData = {
      ...sessionData,
      deliveryCode: data,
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

    const savedProfile = await getCustomerProfile(userId);
    const hasSaved =
      savedProfile && savedProfile.deliveryDetails && savedProfile.contact;
    const savedHint = hasSaved
      ? `\n\n<i>У вас сохранены прошлые данные (${escapeHtml(savedProfile.deliveryType)}: ${escapeHtml(savedProfile.deliveryDetails)}, ${escapeHtml(savedProfile.contact)}). Можно подставить их одной кнопкой ниже.</i>`
      : "";

    const tariffSuffix = data === "del_city" ? "" : " + тариф доставки";
    await editMessageText(
      chatId,
      messageId,
      `${deliveryNote}\n` +
        `Предварительный итог: <b>${totalRub} ₽</b>${tariffSuffix}\n\n` +
        `${getDeliveryPromptText(data)}${savedHint}`,
      hasSaved ? { replyMarkup: savedProfileKb() } : {}
    );
    await answerCallbackQuery(id);
    return;
  }

  // Подстановка сохранённых данных прошлого клиента в 1 клик
  if (data === "use_saved_profile") {
    const savedProfile = await getCustomerProfile(userId);
    if (!savedProfile || !savedProfile.deliveryDetails || !savedProfile.contact) {
      await answerCallbackQuery(id, { text: "Сохранённые данные не найдены" });
      return;
    }

    const sessionData = session.data || {};
    const discounted = Number(
      sessionData.discountedSubtotal ?? sessionData.subtotal ?? 0
    );
    const isCity = savedProfile.deliveryType === "Курьер по городу";
    const deliveryRub = isCity ? calcCityDeliveryRub(discounted) : 0;
    const totalRub = discounted + deliveryRub;

    const nextData = {
      ...sessionData,
      deliveryType:
        savedProfile.deliveryType || sessionData.deliveryType || "Курьер по городу",
      deliveryDetails: savedProfile.deliveryDetails,
      contact: savedProfile.contact,
      deliveryRub,
      totalRub,
    };

    await setSession(chatId, userId, {
      step: ORDER_STEPS.WAITING_CONFIRM,
      data: nextData,
    });
    await touchAbandonedOrder(chatId, userId, ORDER_STEPS.WAITING_CONFIRM, nextData);
    await answerCallbackQuery(id, { text: "Данные подставлены" });
    await sendOrderPreviewCard(chatId, nextData);
    return;
  }

  // Кнопки карточки подтверждения заказа
  if (data === "order_confirm") {
    await answerCallbackQuery(id);
    await finalizeAndSubmitOrder(chatId, userId, callbackQuery.from, session.data || {});
    return;
  }

  if (data === "order_edit_items") {
    await clearSession(chatId, userId);
    await answerCallbackQuery(id);
    await editMessageText(
      chatId,
      messageId,
      "<b>Выберите удобный формат:</b>\n\n" +
        "• <b>МИНИ (100 г) — 249 ₽:</b> для мелких пород, как пробник или на прогулку.\n" +
        "• <b>СТАНДАРТ (300 г) — 690 ₽:</b> основной ходовой формат.\n" +
        "• <b>СЕМЕЙНЫЙ (500 г) — 1190 ₽:</b> выгодный формат для любимых хвостиков.\n" +
        "• <b>ПРОФИ (1000 г) — 1990 ₽:</b> для питомников и дрессировочных площадок.",
      { replyMarkup: formatsKb() }
    );
    return;
  }

  if (data === "order_edit_delivery") {
    const sessionData = session.data || {};
    const discounted = Number(
      sessionData.discountedSubtotal ?? sessionData.subtotal ?? 0
    );
    await setSession(chatId, userId, {
      step: ORDER_STEPS.WAITING_DELIVERY_TYPE,
      data: sessionData,
    });
    await answerCallbackQuery(id);
    await askDeliveryType(chatId, discounted);
    return;
  }

  const handledByCart = await handleCartCallback(callbackQuery);
  await answerCallbackQuery(id);
  if (handledByCart) {
    return;
  }
}