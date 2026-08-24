import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { downloadObject, uploadObject } from "@/lib/storage";
import { splitPdf } from "@/lib/pdf";

export async function POST(req: NextRequest) {
  let bookId = 0;
  try {
    const body = await req.json();
    bookId = Number(body?.bookId) || 0;
  } catch {
    // 400 ниже
  }
  if (!bookId) {
    return NextResponse.json({ error: "Нужен bookId" }, { status: 400 });
  }

  const supabase = getSupabase();
  const { data: book } = await supabase
    .from("books")
    .select("id")
    .eq("id", bookId)
    .maybeSingle();
  if (!book) {
    return NextResponse.json({ error: `Книга ${bookId} не найдена` }, { status: 404 });
  }

  let original: ArrayBuffer;
  try {
    original = await downloadObject(`${bookId}/original.pdf`);
  } catch {
    return NextResponse.json(
      { error: "PDF не найден в Storage — загрузка не завершилась?" },
      { status: 404 },
    );
  }

  let split: Awaited<ReturnType<typeof splitPdf>>;
  try {
    split = await splitPdf(original);
  } catch {
    return NextResponse.json({ error: "Файл не читается как PDF" }, { status: 422 });
  }

  for (let i = 0; i < split.parts.length; i++) {
    await uploadObject(`${bookId}/part-${i + 1}.pdf`, split.parts[i]);
  }

  return NextResponse.json({ parts: split.parts.length, pages: split.pages });
}
