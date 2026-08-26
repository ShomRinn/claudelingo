import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";

const KINDS = ["lexical", "morph", "diacritic", "other"] as const;
type MistakeKind = (typeof KINDS)[number];

/** Невычищенные ошибки — материал для «Работы над ошибками». */
export async function GET() {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("mistakes")
    .select("id, word_id, kind, payload, source, created_at")
    .is("cleared_at", null)
    .order("created_at");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ mistakes: data ?? [] });
}

export async function POST(req: NextRequest) {
  let wordId: number | null = null;
  let kind: MistakeKind | null = null;
  let payload: Record<string, unknown> = {};
  let source = "";
  try {
    const body = await req.json();
    wordId = Number(body?.wordId) || null;
    if (KINDS.includes(body?.kind)) kind = body.kind;
    if (body?.payload && typeof body.payload === "object") payload = body.payload;
    if (typeof body?.source === "string") source = body.source.trim();
  } catch {
    // 400 ниже
  }
  if (!kind || !source) {
    return NextResponse.json(
      { error: "Нужны kind ('lexical'|'morph'|'diacritic'|'other') и source" },
      { status: 400 },
    );
  }

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("mistakes")
    .insert({ word_id: wordId, kind, payload, source })
    .select("id")
    .single();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ id: data.id });
}
