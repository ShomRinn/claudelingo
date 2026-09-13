import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { rate, type SrsCard, type SrsRating, type SrsState } from "@/lib/srs";
import { applyAnswer, isCorrectAnswer } from "@/lib/learned";

const RATINGS: SrsRating[] = ["again", "hard", "good", "easy"];

export async function POST(req: NextRequest) {
  let wordId = 0;
  let rating: SrsRating | null = null;
  let direction: "lt_ru" | "ru_lt" = "lt_ru";
  let desiredRetention = 0.9;
  let clientId: string | null = null;
  try {
    const body = await req.json();
    if (typeof body?.clientId === "string" && body.clientId.length > 0 && body.clientId.length <= 64) {
      clientId = body.clientId;
    }
    wordId = Number(body?.wordId) || 0;
    if (RATINGS.includes(body?.rating)) rating = body.rating;
    if (body?.direction === "ru_lt") direction = "ru_lt";
    const r = Number(body?.desiredRetention);
    if (r >= 0.8 && r <= 0.95) desiredRetention = r;
  } catch {
    // 400 ниже
  }
  if (!wordId || !rating) {
    return NextResponse.json(
      { error: "Нужны wordId и rating ('again'|'hard'|'good'|'easy')" },
      { status: 400 },
    );
  }

  const supabase = getSupabase();
  const { data: word } = await supabase
    .from("words")
    .select(
      "id, state, stability, difficulty, reps, lapses, learning_steps, due_at, last_review, answers_total, answers_correct, correct_streak",
    )
    .eq("id", wordId)
    .maybeSingle();
  if (!word) {
    return NextResponse.json({ error: `Слово ${wordId} не найдено` }, { status: 404 });
  }

  const now = new Date();
  const card: SrsCard = {
    state: word.state as SrsState,
    stability: word.stability,
    difficulty: word.difficulty,
    reps: word.reps,
    lapses: word.lapses,
    learningSteps: word.learning_steps,
    dueAt: new Date(word.due_at),
    lastReview: word.last_review ? new Date(word.last_review) : null,
  };
  const next = rate(card, rating, now, desiredRetention);

  // Ответ из очереди с повторами: сперва застолбить его clientId. Повтор
  // уже применённого ответа упрётся в уникальный индекс — и не сдвинет
  // интервал и серию второй раз.
  if (clientId) {
    const { error: claimError } = await supabase.from("reviews").insert({
      word_id: wordId,
      rating,
      knew: rating !== "again",
      direction,
      client_id: clientId,
    });
    if (claimError) {
      if (claimError.code === "23505") {
        return NextResponse.json({ duplicate: true });
      }
      console.error("[api/review]", claimError.message);
      return NextResponse.json({ error: claimError.message }, { status: 500 });
    }
  }

  const { error: updateError } = await supabase
    .from("words")
    .update({
      state: next.state,
      stability: next.stability,
      difficulty: next.difficulty,
      reps: next.reps,
      lapses: next.lapses,
      learning_steps: next.learningSteps,
      due_at: next.dueAt.toISOString(),
      last_review: next.lastReview?.toISOString() ?? now.toISOString(),
      // счётчики статуса «выучено»: серия и точность вместо календаря
      ...applyAnswer(word, isCorrectAnswer(rating)),
    })
    .eq("id", wordId);
  if (updateError) {
    console.error("[api/review]", updateError.message);
    // ответ не применён — снимаем отметку, чтобы повтор из очереди прошёл
    if (clientId) await supabase.from("reviews").delete().eq("client_id", clientId);
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  if (!clientId) {
    const { error: logError } = await supabase.from("reviews").insert({
      word_id: wordId,
      rating,
      // legacy-поле шага 4: not null, оставляем совместимость
      knew: rating !== "again",
      direction,
    });
    if (logError) {
      console.error("[api/review]", logError.message);
      return NextResponse.json({ error: logError.message }, { status: 500 });
    }
  }

  return NextResponse.json({
    word: {
      id: wordId,
      state: next.state,
      stability: next.stability,
      difficulty: next.difficulty,
      reps: next.reps,
      lapses: next.lapses,
      due_at: next.dueAt.toISOString(),
    },
  });
}
