import { NextResponse } from "next/server";

// Таблиц до миграции 0001 ещё нет, поэтому «select 1» — это пинг PostgREST
// с ключом сервера: 200 от /rest/v1/ означает, что БД жива и ключ валиден.
export async function GET() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("[api/health]", "Supabase env не настроен");
    return NextResponse.json({ error: "Supabase env не настроен" }, { status: 500 });
  }

  const res = await fetch(`${url}/rest/v1/`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    cache: "no-store",
  });

  if (!res.ok) {
    console.error("[api/health]", `Supabase ответил ${res.status}`);
    return NextResponse.json(
      { error: `Supabase ответил ${res.status}` },
      { status: 502 },
    );
  }
  return NextResponse.json({ db: "ok" });
}
