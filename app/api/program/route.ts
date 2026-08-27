import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { deleteObjects, listObjects } from "@/lib/storage";

export async function GET() {
  const supabase = getSupabase();
  const { data: program, error } = await supabase
    .from("programs")
    .select("id, title, created_at")
    .limit(1)
    .maybeSingle();
  if (error) {
    console.error("[api/program]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!program) return NextResponse.json({ program: null });

  const [{ data: chapters }, { data: books }] = await Promise.all([
    supabase
      .from("chapters")
      .select("id, position, title, grammar, vocab_theme, source_refs, status")
      .eq("program_id", program.id)
      .order("position"),
    supabase
      .from("books")
      .select("id, title, source_name, lang")
      .eq("program_id", program.id)
      .order("id"),
  ]);

  return NextResponse.json({
    program: { ...program, chapters: chapters ?? [], books: books ?? [] },
  });
}

export async function DELETE(req: NextRequest) {
  const id = Number(req.nextUrl.searchParams.get("id")) || 0;
  if (!id) return NextResponse.json({ error: "Нужен ?id=" }, { status: 400 });

  const supabase = getSupabase();
  const { data: books } = await supabase
    .from("books")
    .select("id")
    .eq("program_id", id);

  // Каскад БД снесёт books/chapters/lessons; words не трогаем — выученное остаётся
  const { error } = await supabase.from("programs").delete().eq("id", id);
  if (error) {
    console.error("[api/program]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  for (const book of books ?? []) {
    const objects = await listObjects(`${book.id}`).catch(() => [] as string[]);
    await deleteObjects(objects).catch(() => {
      // файлы-сироты в Storage не критичны
    });
  }

  return new NextResponse(null, { status: 204 });
}
