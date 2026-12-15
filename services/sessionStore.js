/**
 * Хранилище состояний пользователей для serverless-окружения.
 * По умолчанию использует Map в памяти процесса.
 * Для продакшена в serverless замените методы на вызовы внешнего хранилища
 * (Redis, Upstash, Cloudflare KV, БД) с ключом `${chatId}:${userId}`.
 */
const memoryStore = new Map();

function makeKey(chatId, userId) {
  return `${chatId}:${userId ?? chatId}`;
}

export async function getSession(chatId, userId) {
  const key = makeKey(chatId, userId);
  const current = memoryStore.get(key);
  return current ? { ...current, data: { ...(current.data || {}) } } : { step: null, data: {} };
}

export async function setSession(chatId, userId, nextSession) {
  const key = makeKey(chatId, userId);
  memoryStore.set(key, {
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
  memoryStore.delete(key);
}