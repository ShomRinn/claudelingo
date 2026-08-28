import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";

/** Полное удаление записи об ошибке (мусорная/неактуальная — вон из очереди). */
export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const id = Number((await ctx.params).id) || 0;
  if (!id) return NextResponse.json({ error: "Нужен id ошибки" }, { status: 400 });

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("mistakes")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[api/mistake]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "Ошибка не найдена" }, { status: 404 });
  return new NextResponse(null, { status: 204 });
}
