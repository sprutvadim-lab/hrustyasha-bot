import {
  ADMIN_TG_URL,
  CITY_DELIVERY_PRICE,
  FREE_DELIVERY_FROM,
  MAX_URL,
  VK_URL,
} from "./config.js";

export function mainMenuKb() {
  return {
    inline_keyboard: [
      [{ text: "🦴 Выбрать формат и заказать", callback_data: "menu_formats" }],
      [
        { text: "🌿 О продукте", callback_data: "menu_about" },
        { text: "🚚 Доставка и оплата", callback_data: "menu_delivery" },
      ],
      [
        { text: "❓ Частые вопросы", callback_data: "menu_faq" },
        { text: "📞 Контакты и ИП", callback_data: "menu_contacts" },
      ],
    ],
  };
}

export function formatsKb() {
  return {
    inline_keyboard: [
      [{ text: "МИНИ (100 г) — 249 ₽", callback_data: "fmt_100g" }],
      [{ text: "СТАНДАРТ (300 г) — 690 ₽ · Хит", callback_data: "fmt_300g" }],
      [{ text: "СЕМЕЙНЫЙ (500 г) — 1190 ₽", callback_data: "fmt_500g" }],
      [{ text: "ПРОФИ (1000 г) — 1990 ₽", callback_data: "fmt_1000g" }],
      [{ text: "⬅️ В главное меню", callback_data: "back_main" }],
    ],
  };
}

export function promoKb() {
  return {
    inline_keyboard: [
      [{ text: "Продолжить без промокода", callback_data: "promo_skip" }],
      [{ text: "⬅️ В главное меню", callback_data: "back_main" }],
    ],
  };
}

export function deliveryTypeKb() {
  return {
    inline_keyboard: [
      [
        {
          text: `Курьер по городу (${CITY_DELIVERY_PRICE} ₽ / от ${FREE_DELIVERY_FROM} ₽ — 0 ₽)`,
          callback_data: "del_city",
        },
      ],
      [{ text: "СДЭК (по тарифам перевозчика)", callback_data: "del_cdek" }],
      [{ text: "Почта России (по тарифам перевозчика)", callback_data: "del_post" }],
      [{ text: "⬅️ В главное меню", callback_data: "back_main" }],
    ],
  };
}

export function backMainKb() {
  return {
    inline_keyboard: [[{ text: "⬅️ В главное меню", callback_data: "back_main" }]],
  };
}

export function contactsKb() {
  return {
    inline_keyboard: [
      [{ text: "Написать в Telegram", url: ADMIN_TG_URL }],
      [{ text: "Написать в MAX", url: MAX_URL }],
      [{ text: "ВКонтакте (Хрустяша)", url: VK_URL }],
      [{ text: "⬅️ В главное меню", callback_data: "back_main" }],
    ],
  };
}
