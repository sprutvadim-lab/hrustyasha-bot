import { handleCallbackQuery } from "./handlers/callback_query.js";
import { handleMessage } from "./handlers/message.js";

export async function routeUpdate(update) {
  if (!update || typeof update !== "object") {
    return;
  }

  if (update.message) {
    await handleMessage(update.message);
    return;
  }

  if (update.callback_query) {
    await handleCallbackQuery(update.callback_query);
  }
}