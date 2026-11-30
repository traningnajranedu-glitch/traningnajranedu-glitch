"use client";

import { useEffect, useState } from "react";
import { attendanceDate, attendanceTime, phaseLabel, type Phase } from "../../lib/attendance";

export default function Attendance() {
  const [session, setSession] = useState<{ date: string; phase: Phase } | null>(null);
  const [civil, setCivil] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let mounted = true;
    async function refresh() {
      try {
        const response = await fetch("/api/attendance", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (mounted) setSession(data);
      } catch {
        if (mounted) setSession(null);
      }
    }
    void refresh();
    const timer = setInterval(refresh, 5000);
    return () => { mounted = false; clearInterval(timer); };
  }, []);

  async function record(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || session.phase === "closed" || pending) return;
    setError("");
    setMessage("");
    setPending(true);
    try {
      const response = await fetch("/api/attendance", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...session, civil }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setMessage(`تم تسجيل ${session.phase === "entry" ? "دخولك" : "خروجك"} الساعة ${attendanceTime(data.recorded_at)}`);
      setCivil("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر تسجيل الحضور.");
    } finally {
      setPending(false);
    }
  }

  return <main className="examScreen" dir="rtl">
    <section className="examCard attendanceCard">
      <a href="/exam">← بوابة المتدرب</a>
      <h1>▦ التحضير اليومي</h1>
      <p>{session ? attendanceDate(session.date) : "جارٍ التحقق من إتاحة التحضير…"}</p>
      {session && <p>{phaseLabel[session.phase]}</p>}
      <form onSubmit={record} className="attendanceFields">
        <label htmlFor="attendance-civil">السجل المدني</label>
        <input id="attendance-civil" dir="ltr" inputMode="numeric" autoComplete="off" required pattern="[0-9]{10}"
          value={civil} disabled={pending || !session || session.phase === "closed"}
          onChange={event => setCivil(event.target.value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) - (digit >= "۰" ? 0x06f0 : 0x0660))).replace(/\D/g, "").slice(0, 10))} />
        <button className="primary" disabled={pending || !session || session.phase === "closed" || civil.length !== 10}>
          {pending ? "جارٍ التسجيل…" : session?.phase === "exit" ? "تسجيل الخروج" : "تسجيل الدخول"}
        </button>
      </form>
      {message && <p role="status">{message}</p>}
      {error && <p className="danger" role="alert">{error}</p>}
    </section>
  </main>;
}
