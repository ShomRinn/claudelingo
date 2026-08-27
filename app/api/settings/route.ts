import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { DEFAULT_SETTINGS, mergeSettings } from "@/lib/clientSettings";

/**
 * Настройки (шаг 60): таблица settings key/value. GET — слитые с
 * дефолтами, PUT — upsert присланных ключей.
 */
export async function GET() {
  const supabase = getSupabase();
  const { data, error } = await supabase.from("settings").select("key, value");
  if (error) {
    console.error("[api/settings]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const raw = Object.fromEntries((data ?? []).map((row) => [row.key, row.value]));
  return NextResponse.json({ settings: mergeSettings(raw) });
}

export async function PUT(req: NextRequest) {
  let incoming: Record<string, unknown> = {};
  try {
    const body = await req.json();
    if (body?.settings && typeof body.settings === "object") incoming = body.settings;
  } catch {
    // 400 ниже
  }
  const known = Object.keys(DEFAULT_SETTINGS);
  const rows = Object.entries(incoming)
    .filter(([key]) => known.includes(key))
    .map(([key, value]) => ({ key, value, updated_at: new Date().toISOString() }));
  if (rows.length === 0) {
    return NextResponse.json({ error: "Нет известных настроек в запросе" }, { status: 400 });
  }

  const supabase = getSupabase();
  const { error } = await supabase.from("settings").upsert(rows, { onConflict: "key" });
  if (error) {
    console.error("[api/settings]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const { data } = await supabase.from("settings").select("key, value");
  const raw = Object.fromEntries((data ?? []).map((row) => [row.key, row.value]));
  return NextResponse.json({ settings: mergeSettings(raw) });
}
