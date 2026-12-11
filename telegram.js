import { BOT_TOKEN } from "../config.js";

const API_BASE = `https://api.telegram.org/bot${BOT_TOKEN}`;

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function callApi(method, payload) {
  if (!BOT_TOKEN) {
    throw new Error("BOT_TOKEN is not configured");
  }

  const response = await fetch(`${API_BASE}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await response.json();
  if (!response.ok || !data.ok) {
    throw new Error(`Telegram API error (${method}): ${JSON.stringify(data)}`);
  }
  return data.result;
}

export async function sendMessage(chatId, text, options = {}) {
  return callApi("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: options.parseMode || "HTML",
    reply_markup: options.replyMarkup,
    link_preview_options: options.disableWebPagePreview
      ? { is_disabled: true }
      : undefined,
  });
}

export async function editMessageText(chatId, messageId, text, options = {}) {
  return callApi("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: options.parseMode || "HTML",
    reply_markup: options.replyMarkup,
    link_preview_options: options.disableWebPagePreview
      ? { is_disabled: true }
      : undefined,
  });
}

export async function answerCallbackQuery(callbackQueryId, options = {}) {
  return callApi("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    text: options.text,
    show_alert: Boolean(options.showAlert),
  });
}