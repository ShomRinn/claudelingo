import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";

export async function POST(req: NextRequest) {
  let chapterId = 0;
  try {
    const body = await req.json();
    chapterId = Number(body?.chapterId) || 0;
  } catch {
    // 400 ниже
  }
  if (!chapterId) {
    return NextResponse.json({ error: "Нужен chapterId" }, { status: 400 });
  }

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("chapters")
    .update({ status: "done" })
    .eq("id", chapterId)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[api/chapter/done]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: `Глава ${chapterId} не найдена` }, { status: 404 });
  }
  return new NextResponse(null, { status: 204 });
}
