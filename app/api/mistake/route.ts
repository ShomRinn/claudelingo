import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";

const KINDS = ["lexical", "morph", "diacritic", "other"] as const;
type MistakeKind = (typeof KINDS)[number];

/** Невычищенные ошибки активного проекта — материал для «Работы над ошибками». */
export async function GET() {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("mistakes")
    .select("id, word_id, kind, payload, source, created_at")
    .eq("program_id", (await activeProgramId(supabase)) ?? 0)
    .is("cleared_at", null)
    .order("created_at");
  if (error) {
    console.error("[api/mistake]", error.message);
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

  // дедуп: та же неотработанная ошибка не плодит дублей —
  // по слову, а для безсловных упражнений по тексту задания
  let dedup = supabase
    .from("mistakes")
    .select("id")
    .is("cleared_at", null)
    .eq("source", source)
    .limit(1);
  let canDedup = true;
  if (wordId) {
    dedup = dedup.eq("word_id", wordId);
  } else if (typeof payload.question === "string") {
    dedup = dedup.eq("payload->>question", payload.question);
  } else if (typeof payload.ru === "string") {
    dedup = dedup.eq("payload->>ru", payload.ru);
  } else {
    canDedup = false;
  }
  if (canDedup) {
    const { data: existing } = await dedup.maybeSingle();
    if (existing) {
      return NextResponse.json({ id: existing.id, deduplicated: true });
    }
  }

  const { data, error } = await supabase
    .from("mistakes")
    .insert({
      word_id: wordId,
      kind,
      payload,
      source,
      program_id: await activeProgramId(supabase),
    })
    .select("id")
    .single();
  if (error) {
    console.error("[api/mistake]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ id: data.id });
}
