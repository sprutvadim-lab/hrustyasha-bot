export const BOT_TOKEN = process.env.BOT_TOKEN || "";
export const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID || "";
export const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || "";

export const CITY_DELIVERY_PRICE = 300;
export const FREE_DELIVERY_FROM = 2500;

export const PROMO_CODES = {
  ХРУСТИМ: 10,
  ПЕРВЫЙХРУСТ: 10,
};

export const VK_URL = "https://vk.ru/xpycm_rnd";
export const TELEGRAM_URL = "https://t.me/xpycm_rnd";
export const ADMIN_TG_URL = "https://t.me/xpycm_rnd";
export const MAX_URL = process.env.MAX_URL || "https://t.me/xpycm_rnd";
export const EMAIL = "xpycm_rnd@mail.ru";

export const REQUISITES_TEXT =
  "ИП Королькова А.А.\n" +
  "ИНН: 616511664083 | ОГРНИП: 326619600169430";

export const FORMATS = {
  "100g": {
    title: "МИНИ (100 г)",
    price: 249,
    desc: "Для мелких пород, как пробник или поощрение на прогулке.",
  },
  "300g": {
    title: "СТАНДАРТ (300 г) · Хит продаж",
    price: 690,
    desc: "Основной ходовой формат для регулярных вкусняшек.",
  },
  "500g": {
    title: "СЕМЕЙНЫЙ (500 г)",
    price: 1190,
    desc: "Выгодный формат для любимых хвостиков.",
  },
  "1000g": {
    title: "ПРОФИ (1000 г)",
    price: 1990,
    desc: "Для питомников, дрессировочных площадок и самых преданных фанатов.",
  },
};

export const ORDER_STEPS = {
  WAITING_QTY: "waiting_qty",
  WAITING_PROMO: "waiting_promo",
  WAITING_DELIVERY_TYPE: "waiting_delivery_type",
  WAITING_DELIVERY_DETAILS: "waiting_delivery_details",
  WAITING_CONTACT: "waiting_contact",
  WAITING_CONFIRM: "waiting_confirm",
};