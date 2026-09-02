import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { dedupeCards, importedCardsSchema } from "@/lib/cards";

const approveSchema = importedCardsSchema.extend({
  topic: z.string().min(1).max(60),
});

/**
 * Сохранение одобренных карточек: вставка в words с темой и без главы.
 * Уже существующие леммы пропускаются (unique lemma) и возвращаются списком.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = approveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Неверный формат карточек" }, { status: 400 });
  }
  const topic = parsed.data.topic.trim();
  const cards = dedupeCards(parsed.data.cards);

  const supabase = getSupabase();
  const { data: existingRows, error: existingError } = await supabase
    .from("words")
    .select("lemma")
    .eq("program_id", (await activeProgramId(supabase)) ?? 0)
    .in("lemma", cards.map((c) => c.lt));
  if (existingError) {
    console.error("[api/cards/approve]", existingError.message);
    return NextResponse.json({ error: existingError.message }, { status: 500 });
  }
  const existing = new Set((existingRows ?? []).map((r) => r.lemma));
  const fresh = cards.filter((c) => !existing.has(c.lt));

  if (fresh.length > 0) {
    const programId = await activeProgramId(supabase);
    const { error: insertError } = await supabase.from("words").insert(
      fresh.map((c) => ({
        lemma: c.lt,
        ru: c.ru,
        example: c.example ?? null,
        topic,
        chapter_id: null,
        program_id: programId,
      })),
    );
    if (insertError) {
      console.error("[api/cards/approve]", insertError.message);
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }
  }

  return NextResponse.json({
    inserted: fresh.length,
    skipped: cards.length - fresh.length,
    topic,
  });
}
