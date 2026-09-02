import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { doneChapterIds, learnerWords } from "@/lib/learnerWords";
import { fillWordMorphology } from "@/lib/morph/fillWord";
import { langProfile } from "@/lib/langs";

export const maxDuration = 120;

/**
 * Без параметров — слова без морфологии (фронт заполняет по одному).
 * ?wordId= — карточка слова с парадигмой для таблицы склонения.
 */
export async function GET(req: NextRequest) {
  const supabase = getSupabase();
  const wordId = Number(req.nextUrl.searchParams.get("wordId")) || 0;
  if (wordId) {
    const { data: word, error } = await supabase
      .from("words")
      .select("id, lemma, ru, pos, morphology, stability")
      .eq("id", wordId)
      .maybeSingle();
    if (error) {
      console.error("[api/morph]", error.message);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!word) {
      return NextResponse.json({ error: `Слово ${wordId} не найдено` }, { status: 404 });
    }
    return NextResponse.json({ word });
  }

  const programId = await activeProgramId(supabase);
  const { data: programRow } = await supabase
    .from("programs")
    .select("lang")
    .eq("id", programId ?? 0)
    .maybeSingle();
  if (!langProfile(programRow?.lang).hasMorphology) {
    return NextResponse.json({ pending: [] });
  }
  const { data, error } = await supabase
    .from("words")
    .select("id, lemma, chapter_id, program_id")
    .eq("program_id", programId ?? 0)
    .is("morphology", null)
    .order("id");
  if (error) {
    console.error("[api/morph]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  // формы заполняем только словам, доступным ученику (пройденные главы)
  const pending = learnerWords(data ?? [], await doneChapterIds(supabase, programId), programId).map(
    ({ id, lemma }) => ({ id, lemma }),
  );
  return NextResponse.json({ pending });
}

/** Заполнить парадигму одного слова: {wordId}. Пишем только validated. */
export async function POST(req: NextRequest) {
  let wordId = 0;
  try {
    const body = await req.json();
    wordId = Number(body?.wordId) || 0;
  } catch {
    // 400 ниже
  }
  if (!wordId) {
    return NextResponse.json({ error: "Нужен wordId" }, { status: 400 });
  }

  const supabase = getSupabase();
  const { data: word } = await supabase
    .from("words")
    .select("id, lemma, ru, morphology")
    .eq("id", wordId)
    .maybeSingle();
  if (!word) {
    return NextResponse.json({ error: `Слово ${wordId} не найдено` }, { status: 404 });
  }

  try {
    const outcome = await fillWordMorphology(supabase, word);
    if (outcome.status === "cached") {
      return NextResponse.json({ pos: null, forms: outcome.forms, cached: true });
    }
    if (outcome.status === "rejected") {
      return NextResponse.json(
        { error: `Валидатор не подтвердил формы: ${outcome.errors.join("; ").slice(0, 300)}` },
        { status: 422 },
      );
    }
    return NextResponse.json({ pos: outcome.pos, forms: outcome.forms, cached: false });
  } catch (e) {
    console.error("[api/morph]", e instanceof Error ? e.message : "Модель недоступна");
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Модель недоступна" },
      { status: 502 },
    );
  }
}
