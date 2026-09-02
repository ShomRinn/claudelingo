import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { createSignedUploadUrl } from "@/lib/storage";
import { PROJECT_LANGS } from "@/lib/langs";

export async function POST(req: NextRequest) {
  let fileName = "";
  let newProject = false;
  let projectTitle = "";
  let targetLang = "lt";
  let teachingLang: "ru" | "en" = "ru";
  let intoProgramId = 0;
  try {
    const body = await req.json();
    fileName = typeof body?.fileName === "string" ? body.fileName.trim() : "";
    newProject = body?.newProject === true;
    projectTitle = typeof body?.projectTitle === "string" ? body.projectTitle.trim() : "";
    if (PROJECT_LANGS.includes(body?.targetLang)) targetLang = body.targetLang;
    if (body?.teachingLang === "en") teachingLang = "en";
    intoProgramId = Number(body?.programId) || 0;
  } catch {
    // невалидный JSON — отдадим 400 ниже
  }
  if (!fileName) {
    return NextResponse.json({ error: "Нужен fileName" }, { status: 400 });
  }
  if (!fileName.toLowerCase().endsWith(".pdf")) {
    return NextResponse.json({ error: "Принимаются только PDF" }, { status: 400 });
  }

  const supabase = getSupabase();

  // Книга вливается в указанный/активный проект либо открывает новый
  let program: { id: number } | null = null;
  if (!newProject) {
    const id = intoProgramId || (await activeProgramId(supabase));
    if (id) program = { id };
  }
  if (!program) {
    const title = projectTitle || fileName.replace(/\.pdf$/i, "");
    const { data, error } = await supabase
      .from("programs")
      .insert({
        title,
        source_name: fileName,
        lang: targetLang,
        teaching_lang: teachingLang,
      })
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
      lang: "auto",
    })
    .select("id")
    .single();
  if (bookError) {
    console.error("[api/program/upload-url]", bookError.message);
    return NextResponse.json({ error: bookError.message }, { status: 500 });
  }

  try {
    const uploadUrl = await createSignedUploadUrl(`${book.id}/original.pdf`);
    return NextResponse.json({ bookId: book.id, programId: program.id, uploadUrl });
  } catch (e) {
    console.error("[api/program/upload-url]", e instanceof Error ? e.message : "Storage недоступен");
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Storage недоступен" },
      { status: 502 },
    );
  }
}
