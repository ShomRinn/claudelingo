import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { embeddedChapterTitle, topicOf } from "@/lib/cards";

/**
 * Операции над темой (отображаемым названием): rename пишет новое имя в
 * words.topic всем словам темы (включая слова глав — у них появляется
 * явная тема-override), delete удаляет слова темы вместе с прогрессом.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const action = body?.action as "rename" | "delete" | undefined;
  const topic = typeof body?.topic === "string" ? body.topic.trim() : "";
  const newName = typeof body?.newName === "string" ? body.newName.trim() : "";
  if (!topic || (action !== "rename" && action !== "delete")) {
    return NextResponse.json({ error: "Нужны action (rename|delete) и topic" }, { status: 400 });
  }
  if (action === "rename" && (newName.length < 2 || newName.length > 60)) {
    return NextResponse.json({ error: "Название темы: 2–60 символов" }, { status: 400 });
  }

  const supabase = getSupabase();
  const { data: words, error } = await supabase
    .from("words")
    .select("id, topic, chapter:chapters(title)")
    .eq("program_id", (await activeProgramId(supabase)) ?? 0);
  if (error) {
    console.error("[api/topics]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const ids = (words ?? [])
    .filter((w) => topicOf({ topic: w.topic, chapterTitle: embeddedChapterTitle(w.chapter) }) === topic)
    .map((w) => w.id);
  if (ids.length === 0) {
    return NextResponse.json({ error: `Тема «${topic}» не найдена` }, { status: 404 });
  }

  if (action === "rename") {
    const { error: updateError } = await supabase
      .from("words")
      .update({ topic: newName })
      .in("id", ids);
    if (updateError) {
      console.error("[api/topics]", updateError.message);
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }
    return NextResponse.json({ renamed: ids.length, topic: newName });
  }

  const { error: deleteError } = await supabase.from("words").delete().in("id", ids);
  if (deleteError) {
    console.error("[api/topics]", deleteError.message);
    return NextResponse.json({ error: deleteError.message }, { status: 500 });
  }
  return NextResponse.json({ deleted: ids.length });
}
