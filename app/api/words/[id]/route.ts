import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";

/** Правка одного слова (страница «Карточки»): текстовые поля и тема. */
export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const id = Number((await ctx.params).id) || 0;
  if (!id) return NextResponse.json({ error: "Нужен id слова" }, { status: 400 });

  const body = await req.json().catch(() => null);
  const patch: Record<string, string | null> = {};
  if (typeof body?.lemma === "string" && body.lemma.trim()) patch.lemma = body.lemma.trim();
  if (typeof body?.ru === "string" && body.ru.trim()) patch.ru = body.ru.trim();
  if (typeof body?.example === "string") patch.example = body.example.trim() || null;
  if (typeof body?.topic === "string") patch.topic = body.topic.trim() || null;
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "Нечего менять" }, { status: 400 });
  }
  // лемма изменилась — озвучка и парадигма больше не соответствуют слову
  if (patch.lemma) {
    patch.audio_path = null;
    patch.morphology = null;
  }

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("words")
    .update(patch)
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[api/words]", error.message);
    const conflict = error.code === "23505";
    return NextResponse.json(
      { error: conflict ? "Такое слово уже есть в словаре" : error.message },
      { status: conflict ? 409 : 500 },
    );
  }
  if (!data) return NextResponse.json({ error: "Слово не найдено" }, { status: 404 });
  return new NextResponse(null, { status: 204 });
}

/** Удаление слова вместе с его прогрессом (FSRS-поля живут в этой же строке). */
export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const id = Number((await ctx.params).id) || 0;
  if (!id) return NextResponse.json({ error: "Нужен id слова" }, { status: 400 });

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("words")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[api/words]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "Слово не найдено" }, { status: 404 });
  return new NextResponse(null, { status: 204 });
}
