/**
 * Хранилище состояний пользователей, профилей клиентов, блокировок от дублей
 * и напоминаний на базе Upstash Redis (с fallback в оперативную память).
 */
const memoryStore = new Map();
const reminderStore = new Map();
const profileStore = new Map();
const lockStore = new Map();

const SESSION_PREFIX = "hrustyasha:session:";
const REMINDER_PREFIX = "hrustyasha:reminder:";
const PROFILE_PREFIX = "hrustyasha:customer:";
const LOCK_PREFIX = "hrustyasha:lock:";

function getRedisConfig() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/+$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || "";
  if (!url || !token) return null;
  return { url, token };
}

async function redisCommand(commandParts) {
  const cfg = getRedisConfig();
  if (!cfg) return null;

  const res = await fetch(cfg.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commandParts),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Upstash Redis error ${res.status}: ${text}`);
  }

  const json = await res.json();
  if (json.error) {
    throw new Error(`Upstash Redis command error: ${json.error}`);
  }
  return json.result;
}

function makeKey(chatId, userId) {
  return `${chatId}:${userId ?? chatId}`;
}

export async function acquireActionLock(lockName, ttlSeconds = 30) {
  const fullKey = `${LOCK_PREFIX}${lockName}`;
  const cfg = getRedisConfig();

  if (cfg) {
    try {
      const res = await redisCommand([
        "SET",
        fullKey,
        String(Date.now()),
        "EX",
        ttlSeconds,
        "NX",
      ]);
      return res === "OK";
    } catch (err) {
      console.error("Ошибка блокировки в Redis:", err);
    }
  }

  const now = Date.now();
  const expiresAt = lockStore.get(fullKey) || 0;
  if (expiresAt > now) return false;
  lockStore.set(fullKey, now + ttlSeconds * 1000);
  return true;
}

export async function getCustomerProfile(userId) {
  if (!userId) return null;
  const key = `${PROFILE_PREFIX}${userId}`;
  const cfg = getRedisConfig();

  if (cfg) {
    try {
      const raw = await redisCommand(["GET", key]);
      if (!raw) return null;
      return typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch (err) {
      console.error("Ошибка чтения профиля клиента из Redis:", err);
    }
  }

  return profileStore.get(String(userId)) || null;
}

export async function saveCustomerProfile(userId, profile) {
  if (!userId || !profile) return;
  const key = `${PROFILE_PREFIX}${userId}`;
  const payload = {
    deliveryType: profile.deliveryType || "",
    deliveryDetails: profile.deliveryDetails || "",
    contact: profile.contact || "",
    updatedAt: Date.now(),
  };
  const cfg = getRedisConfig();

  if (cfg) {
    try {
      // Храним профиль клиента 180 дней
      await redisCommand([
        "SET",
        key,
        JSON.stringify(payload),
        "EX",
        15552000,
      ]);
      return;
    } catch (err) {
      console.error("Ошибка записи профиля клиента в Redis:", err);
    }
  }

  profileStore.set(String(userId), payload);
}

export async function getSession(chatId, userId) {
  const key = makeKey(chatId, userId);
  const cfg = getRedisConfig();

  if (cfg) {
    try {
      const raw = await redisCommand(["GET", `${SESSION_PREFIX}${key}`]);
      if (!raw) return { step: null, data: {} };
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      return {
        step: parsed.step ?? null,
        data: { ...(parsed.data || {}) },
      };
    } catch (err) {
      console.error("Ошибка чтения сессии из Redis:", err);
    }
  }

  const current = memoryStore.get(key);
  return current
    ? { ...current, data: { ...(current.data || {}) } }
    : { step: null, data: {} };
}

export async function setSession(chatId, userId, nextSession) {
  const key = makeKey(chatId, userId);
  const value = {
    step: nextSession.step ?? null,
    data: { ...(nextSession.data || {}) },
  };
  const cfg = getRedisConfig();

  if (cfg) {
    try {
      await redisCommand([
        "SET",
        `${SESSION_PREFIX}${key}`,
        JSON.stringify(value),
        "EX",
        604800,
      ]);
      return;
    } catch (err) {
      console.error("Ошибка записи сессии в Redis:", err);
    }
  }

  const prev = memoryStore.get(key) || {};
  memoryStore.set(key, { ...prev, ...value });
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
  const cfg = getRedisConfig();

  if (cfg) {
    try {
      await redisCommand(["DEL", `${SESSION_PREFIX}${key}`]);
      return;
    } catch (err) {
      console.error("Ошибка очистки сессии в Redis:", err);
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
  const cfg = getRedisConfig();

  if (cfg) {
    try {
      const raw = await redisCommand(["GET", `${REMINDER_PREFIX}${key}`]);
      if (!raw) return null;
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      return { ...parsed };
    } catch (err) {
      console.error("Ошибка чтения напоминания из Redis:", err);
    }
  }

  const rec = reminderStore.get(key);
  return rec ? { ...rec } : null;
}

export async function setReminderRecord(chatId, userId, patch) {
  const key = makeKey(chatId, userId);
  const existing = await getReminderRecord(chatId, userId);
  const prev = existing || {
    chatId,
    userId: userId ?? chatId,
  };
  const next = { ...prev, ...patch };
  const cfg = getRedisConfig();

  if (cfg) {
    try {
      await redisCommand([
        "SET",
        `${REMINDER_PREFIX}${key}`,
        JSON.stringify(next),
        "EX",
        5184000,
      ]);
      return next;
    } catch (err) {
      console.error("Ошибка записи напоминания в Redis:", err);
    }
  }

  reminderStore.set(key, next);
  return next;
}

export async function listReminderRecords() {
  const cfg = getRedisConfig();

  if (cfg) {
    try {
      const keys = await redisCommand(["KEYS", `${REMINDER_PREFIX}*`]);
      if (!Array.isArray(keys) || keys.length === 0) return [];

      const values = await redisCommand(["MGET", ...keys]);
      if (!Array.isArray(values)) return [];

      return values
        .filter(Boolean)
        .map((raw) => {
          try {
            return typeof raw === "string" ? JSON.parse(raw) : raw;
          } catch {
            return null;
          }
        })
        .filter(Boolean);
    } catch (err) {
      console.error("Ошибка получения списка напоминаний из Redis:", err);
    }
  }

  return Array.from(reminderStore.values()).map((rec) => ({ ...rec }));
}