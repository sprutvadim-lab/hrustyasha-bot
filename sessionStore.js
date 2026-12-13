/**
 * Хранилище состояний пользователей и напоминаний.
 * Использует единый ключ `${chatId}:${userId ?? chatId}` и сохраняет
 * данные сессии вместе с отметками напоминаний.
 */
const memoryStore = new Map();
const reminderStore = new Map();

function makeKey(chatId, userId) {
  return `${chatId}:${userId ?? chatId}`;
}

export async function getSession(chatId, userId) {
  const key = makeKey(chatId, userId);
  const current = memoryStore.get(key);
  return current
    ? { ...current, data: { ...(current.data || {}) } }
    : { step: null, data: {} };
}

export async function setSession(chatId, userId, nextSession) {
  const key = makeKey(chatId, userId);
  const prev = memoryStore.get(key) || {};
  memoryStore.set(key, {
    ...prev,
    step: nextSession.step ?? null,
    data: { ...(nextSession.data || {}) },
  });
}

export async function updateSessionData(chatId, userId, patchData) {
  const current = await getSession(chatId, userId);
  await setSession(chatId, userId, {
    step: current.step,
    data: { ...current.data, ...patchData },
  });
}

export async function clearSession(chatId, userId) {
  const key = makeKey(chatId, userId);
  const prev = memoryStore.get(key) || {};
  memoryStore.set(key, {
    ...prev,
    step: null,
    data: {},
  });
}

export async function getReminderRecord(chatId, userId) {
  const key = makeKey(chatId, userId);
  const rec = reminderStore.get(key);
  return rec ? { ...rec } : null;
}

export async function setReminderRecord(chatId, userId, patch) {
  const key = makeKey(chatId, userId);
  const prev = reminderStore.get(key) || {
    chatId,
    userId: userId ?? chatId,
  };
  const next = { ...prev, ...patch };
  reminderStore.set(key, next);
  return next;
}

export async function listReminderRecords() {
  return Array.from(reminderStore.values()).map((rec) => ({ ...rec }));
}