"use client";

import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { attendanceDate, attendanceTime, phaseLabel, todayInRiyadh, type Phase } from "../../../lib/attendance";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
type Row = { id: string; name: string; entry: string | null; exit: string | null };

function duration(entry: string, exit: string) {
  const minutes = Math.floor((Date.parse(exit) - Date.parse(entry)) / 60000);
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} ساعة و${minutes % 60} دقيقة` : `${minutes} دقيقة`;
}

export default function AdminAttendance() {
  const [date, setDate] = useState(todayInRiyadh);
  const [report, setReport] = useState<{ phase: Phase | null; rows: Row[] } | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!date) return;
    let mounted = true;
    async function refresh() {
      const [session, rows] = await Promise.all([
        supabase.from("training_days").select("phase").eq("training_date", date).maybeSingle(),
        supabase.rpc("daily_attendance_report", { day: date }),
      ]);
      if (!mounted) return;
      if (session.error || rows.error || !rows.data) {
        setError(!rows.data && !rows.error ? "سجّل الدخول بحساب مدير النظام لعرض التحضير." : "تعذر تحميل كشف الحضور. حاول التحديث.");
        return;
      }
      setReport({ phase: session.data?.phase ?? null, rows: rows.data });
    }
    void refresh();
    return () => { mounted = false; };
  }, [date, revision]);

  async function changePhase(next: Phase) {
    if (!report || busy || date !== todayInRiyadh()) return;
    setBusy(true);
    setError("");
    try {
      const result = report.phase === null
        ? await supabase.from("training_days").insert({ training_date: date, phase: next }).select("phase").maybeSingle()
        : await supabase.from("training_days").update({ phase: next }).eq("training_date", date).eq("phase", report.phase).select("phase").maybeSingle();
      if (result.error || !result.data) {
        setError("تعذر تحديث المرحلة. حدّث الكشف ثم حاول مرة أخرى.");
      } else {
        setReport({ ...report, phase: next });
        setRevision(value => value + 1);
      }
    } finally {
      setBusy(false);
    }
  }

  const phase = report?.phase ?? null;
  const next = phase === null ? "entry" : phase === "entry" ? "exit" : phase === "exit" ? "closed" : null;
  return <main className="examScreen" dir="rtl">
    <section className="examCard">
      <a href="/">← لوحة التحكم</a>
      <h1>▦ التحضير اليومي</h1>
      <div className="headActions">
        <label htmlFor="training-date">يوم التدريب</label>
        <input id="training-date" type="date" value={date} disabled={busy} onChange={event => {
          setReport(null); setError(""); setDate(event.target.value);
        }} />
        <button className="secondary" disabled={!date || busy} onClick={() => {
          setError(""); setRevision(value => value + 1);
        }}>تحديث الكشف</button>
        {report && next && date === todayInRiyadh() && <button className="primary" disabled={busy}
          onClick={() => void changePhase(next)}>
          {next === "entry" ? "فتح تسجيل الدخول" : next === "exit" ? "فتح تسجيل الخروج" : "إغلاق التحضير"}
        </button>}
        {report && phase === "closed" && date === todayInRiyadh() && <>
          <button type="button" className="primary" disabled={busy} onClick={() => void changePhase("entry")}>
            إعادة فتح تسجيل الدخول
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => void changePhase("exit")}>
            إعادة فتح تسجيل الخروج
          </button>
        </>}
      </div>
      {error && <p role="alert" className="danger">{error}</p>}
      {report && <>
        <p>{attendanceDate(date)} · {phase ? phaseLabel[phase] : "لم يُفتح التحضير"}</p>
        <div className="attendanceTable"><table>
          <thead><tr><th>المتدرب</th><th>الدخول</th><th>الخروج</th><th>مدة الحضور</th><th>الحالة</th></tr></thead>
          <tbody>{report.rows.map(row => <tr key={row.id}>
            <th scope="row">{row.name}</th><td>{row.entry ? attendanceTime(row.entry) : "—"}</td>
            <td>{row.exit ? attendanceTime(row.exit) : "—"}</td>
            <td>{row.entry && row.exit ? duration(row.entry, row.exit) : "—"}</td>
            <td>{row.exit ? "مكتمل" : row.entry ? "دخول فقط" : "لم يسجّل حضورًا"}</td>
          </tr>)}</tbody>
        </table></div>
        {!report.rows.length && <p>لا يوجد متدربون في الكشف.</p>}
      </>}
    </section>
  </main>;
}
