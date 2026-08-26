const BUCKET = "books";

function env() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase env не настроен");
  return { url, key };
}

/**
 * Прямые вызовы Storage API. Новые sb_secret-ключи Storage принимает
 * только в заголовке apikey (Bearer с не-JWT даёт Invalid Compact JWS),
 * поэтому не supabase-js, а fetch с нужными заголовками.
 */
export async function createSignedUploadUrl(path: string): Promise<string> {
  const { url, key } = env();
  const res = await fetch(`${url}/storage/v1/object/upload/sign/${BUCKET}/${path}`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 7200 }),
  });
  if (!res.ok) {
    throw new Error(`Storage sign ${res.status}: ${await res.text()}`);
  }
  const { url: signedPath } = (await res.json()) as { url: string };
  // API возвращает относительный путь вида /object/upload/sign/…?token=…
  return `${url}/storage/v1${signedPath}`;
}

export async function downloadObject(path: string): Promise<ArrayBuffer> {
  const { url, key } = env();
  const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${path}`, {
    headers: { apikey: key },
  });
  if (!res.ok) throw new Error(`Storage download ${res.status} для ${path}`);
  return res.arrayBuffer();
}

export async function uploadObject(
  path: string,
  data: Uint8Array,
  contentType = "application/pdf",
  bucket = BUCKET,
): Promise<void> {
  const { url, key } = env();
  const res = await fetch(`${url}/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": contentType, "x-upsert": "true" },
    body: data as unknown as BodyInit,
  });
  if (!res.ok) throw new Error(`Storage upload ${res.status} для ${path}: ${await res.text()}`);
}

/** Публичный URL объекта в публичном бакете. */
export function publicUrl(bucket: string, path: string): string {
  const { url } = env();
  return `${url}/storage/v1/object/public/${bucket}/${path}`;
}

/** Существует ли объект в публичном бакете (HEAD по публичному URL). */
export async function publicObjectExists(bucket: string, path: string): Promise<boolean> {
  const res = await fetch(publicUrl(bucket, path), { method: "HEAD" }).catch(() => null);
  return Boolean(res?.ok);
}

export async function listObjects(prefix: string): Promise<string[]> {
  const { url, key } = env();
  const res = await fetch(`${url}/storage/v1/object/list/${BUCKET}`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ prefix, limit: 1000 }),
  });
  if (!res.ok) throw new Error(`Storage list ${res.status}`);
  const items = (await res.json()) as { name: string }[];
  return items.map((i) => `${prefix}/${i.name}`.replace(/^\/+/, ""));
}

export async function deleteObjects(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { url, key } = env();
  const res = await fetch(`${url}/storage/v1/object/${BUCKET}`, {
    method: "DELETE",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ prefixes: paths }),
  });
  if (!res.ok) throw new Error(`Storage delete ${res.status}`);
}
