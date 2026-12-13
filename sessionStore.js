/**
 * Постоянное хранилище состояний пользователей и напоминаний на базе Upstash Redis REST API.
 * Если переменные окружения UPSTASH_REDIS_REST_URL и UPSTASH_REDIS_REST_TOKEN не заданы,
 * автоматически откатывается на память процесса (Map).
 */
const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/+$/, "");
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || "";
const USE_REDIS = Boolean(UPSTASH_URL && UPSTASH_TOKEN);

const memoryStore = new Map();
const reminderStore = new Map();

const REMINDERS_INDEX_KEY = "hrustyasha:reminders:index";

function makeKey(chatId, userId) {
  return `${chatId}:${userId ?? chatId}`;
}

function sessionRedisKey(key) {
  return `hrustyasha:session:${key}`;
}

function reminderRedisKey(key) {
  return `hrustyasha:reminder:${key}`;
}

async function redisPipeline(commands) {
  const res = await fetch(`${UPSTASH_URL}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${UPSTASH_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commands),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Upstash pipeline error ${res.status}: ${text}`);
  }

  return res.json();
}

async function redisCommand(...args) {
  const results = await redisPipeline([args]);
  const first = Array.isArray(results) ? results[0] : null;
  if (first && first.error) {
    throw new Error(`Upstash command error: ${first.error}`);
  }
  return first ? first.result : null;
}

export async function getSession(chatId, userId) {
  const key = makeKey(chatId, userId);

  if (USE_REDIS) {
    try {
      const raw = await redisCommand("GET", sessionRedisKey(key));
      if (!raw) return { step: null, data: {} };
      const parsed = JSON.parse(raw);
      return {
        step: parsed.step ?? null,
        data: { ...(parsed.data || {}) },
      };
    } catch (err) {
      console.error("Redis getSession error:", err);
    }
  }

  const current = memoryStore.get(key);
  return current
    ? { ...current, data: { ...(current.data || {}) } }
    : { step: null, data: {} };
}

export async function setSession(chatId, userId, nextSession) {
  const key = makeKey(chatId, userId);
  const payload = {
    step: nextSession.step ?? null,
    data: { ...(nextSession.data || {}) },
  };

  if (USE_REDIS) {
    try {
      // Храним сессию 7 дней (604800 сек)
      await redisCommand(
        "SET",
        sessionRedisKey(key),
        JSON.stringify(payload),
        "EX",
        604800
      );
      return;
    } catch (err) {
      console.error("Redis setSession error:", err);
    }
  }

  const prev = memoryStore.get(key) || {};
  memoryStore.set(key, { ...prev, ...payload });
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

  if (USE_REDIS) {
    try {
      await redisCommand("DEL", sessionRedisKey(key));
      return;
    } catch (err) {
      console.error("Redis clearSession error:", err);
    }
  }

  const prev = memoryStore.get(key) || {};
  memoryStore.set(key, {
    ...prev,
    step: null,
    data: {},
  });
}

export async function getReminderRecord(chatId, userId) {
  const key = makeKey(chatId, userId);

  if (USE_REDIS) {
    try {
      const raw = await redisCommand("GET", reminderRedisKey(key));
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      console.error("Redis getReminderRecord error:", err);
    }
  }

  const rec = reminderStore.get(key);
  return rec ? { ...rec } : null;
}

export async function setReminderRecord(chatId, userId, patch) {
  const key = makeKey(chatId, userId);
  const prev = (await getReminderRecord(chatId, userId)) || {
    chatId,
    userId: userId ?? chatId,
  };
  const next = { ...prev, ...patch };

  if (USE_REDIS) {
    try {
      await redisPipeline([
        ["SET", reminderRedisKey(key), JSON.stringify(next)],
        ["SADD", REMINDERS_INDEX_KEY, key],
      ]);
      return next;
    } catch (err) {
      console.error("Redis setReminderRecord error:", err);
    }
  }

  reminderStore.set(key, next);
  return next;
}

export async function listReminderRecords() {
  if (USE_REDIS) {
    try {
      const keys = await redisCommand("SMEMBERS", REMINDERS_INDEX_KEY);
      if (!Array.isArray(keys) || keys.length === 0) return [];

      const commands = keys.map((k) => ["GET", reminderRedisKey(k)]);
      const results = await redisPipeline(commands);

      return results
        .map((item) => {
          if (!item || !item.result) return null;
          try {
            return JSON.parse(item.result);
          } catch {
            return null;
          }
        })
        .filter(Boolean);
    } catch (err) {
      console.error("Redis listReminderRecords error:", err);
    }
  }

  return Array.from(reminderStore.values()).map((rec) => ({ ...rec }));
}