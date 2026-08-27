import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";

export async function POST(req: NextRequest) {
  let id = 0;
  try {
    const body = await req.json();
    id = Number(body?.id) || 0;
  } catch {
    // 400 ниже
  }
  if (!id) {
    return NextResponse.json({ error: "Нужен id" }, { status: 400 });
  }

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("mistakes")
    .update({ cleared_at: new Date().toISOString() })
    .eq("id", id)
    .is("cleared_at", null)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[api/mistake/clear]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json(
      { error: `Открытая ошибка ${id} не найдена` },
      { status: 404 },
    );
  }
  return new NextResponse(null, { status: 204 });
}
