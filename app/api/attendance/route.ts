import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { todayInRiyadh } from "../../../lib/attendance";

const database = () => createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);
const unavailable = () => NextResponse.json({ error: "تعذر الاتصال بخدمة التحضير. حاول مجددًا." }, { status: 503 });

export async function GET() {
  try {
    const date = todayInRiyadh();
    const { data, error } = await database().from("training_days").select("phase").eq("training_date", date).maybeSingle();
    if (error) return unavailable();
    return NextResponse.json({ date, phase: data?.phase ?? "closed" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return unavailable();
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body.civil !== "string" || !/^\d{10}$/.test(body.civil) ||
      typeof body.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.date) ||
      !["entry", "exit"].includes(body.phase)) {
    return NextResponse.json({ error: "أدخل سجلًا مدنيًا مكونًا من 10 أرقام." }, { status: 400 });
  }
  try {
    const { data, error } = await database().rpc("record_daily_attendance", {
      civil: body.civil, day: body.date, action: body.phase,
    });
    if (error || !data) return unavailable();
    return NextResponse.json(data, { status: data.error ? 409 : 200 });
  } catch {
    return unavailable();
  }
}
