import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { createSignedUploadUrl } from "@/lib/storage";

export async function POST(req: NextRequest) {
  let fileName = "";
  let lang = "";
  try {
    const body = await req.json();
    fileName = typeof body?.fileName === "string" ? body.fileName.trim() : "";
    lang = body?.lang === "lt" ? "lt" : body?.lang === "ru" ? "ru" : "";
  } catch {
    // невалидный JSON — отдадим 400 ниже
  }
  if (!fileName || !lang) {
    return NextResponse.json(
      { error: "Нужны fileName и lang ('ru' | 'lt')" },
      { status: 400 },
    );
  }
  if (!fileName.toLowerCase().endsWith(".pdf")) {
    return NextResponse.json({ error: "Принимаются только PDF" }, { status: 400 });
  }

  const supabase = getSupabase();

  // Программа одна; первая загрузка создаёт её
  let { data: program } = await supabase
    .from("programs")
    .select("id")
    .limit(1)
    .maybeSingle();
  if (!program) {
    const title = fileName.replace(/\.pdf$/i, "");
    const { data, error } = await supabase
      .from("programs")
      .insert({ title, source_name: fileName })
      .select("id")
      .single();
    if (error) {
      console.error("[api/program/upload-url]", error.message);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    program = data;
  }

  const { data: book, error: bookError } = await supabase
    .from("books")
    .insert({
      program_id: program.id,
      title: fileName.replace(/\.pdf$/i, ""),
      source_name: fileName,
      lang,
    })
    .select("id")
    .single();
  if (bookError) {
    console.error("[api/program/upload-url]", bookError.message);
    return NextResponse.json({ error: bookError.message }, { status: 500 });
  }

  try {
    const uploadUrl = await createSignedUploadUrl(`${book.id}/original.pdf`);
    return NextResponse.json({ bookId: book.id, uploadUrl });
  } catch (e) {
    console.error("[api/program/upload-url]", e instanceof Error ? e.message : "Storage недоступен");
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Storage недоступен" },
      { status: 502 },
    );
  }
}
