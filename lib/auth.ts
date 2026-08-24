const SALT = "claudelingo-session-v1";

/** Имя httpOnly-cookie сессии. */
export const SESSION_COOKIE = "session";

/** Срок жизни cookie — 90 дней (в секундах). */
export const SESSION_MAX_AGE = 90 * 24 * 60 * 60;

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return toHex(digest);
}

/**
 * Значение cookie — детерминированный дайджест пароля с солью.
 * Web Crypto, чтобы одинаково работать в edge (proxy) и node (route handlers).
 */
export async function sessionToken(): Promise<string> {
  const pw = process.env.APP_PASSWORD;
  if (!pw) throw new Error("APP_PASSWORD не задан в окружении");
  return sha256Hex(`${SALT}:${pw}`);
}

/**
 * Сравнение без ранних выходов: обе строки хэшируются, дайджесты
 * сравниваются побайтово через XOR — длина и содержимое не влияют на время.
 */
export async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
  let diff = 0;
  for (let i = 0; i < ha.length; i++) {
    diff |= ha.charCodeAt(i) ^ hb.charCodeAt(i);
  }
  return diff === 0;
}
