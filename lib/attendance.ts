export const todayInRiyadh = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());

export const attendanceTime = (value: string) => new Intl.DateTimeFormat("ar-SA", {
  timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit",
}).format(new Date(value));

export const attendanceDate = (value: string) => new Intl.DateTimeFormat("ar-SA", {
  timeZone: "Asia/Riyadh", calendar: "gregory", dateStyle: "full",
}).format(new Date(value + "T12:00:00Z"));

export const phaseLabel = {
  entry: "تسجيل الدخول مفتوح",
  exit: "تسجيل الخروج مفتوح",
  closed: "التحضير مغلق",
};

export type Phase = keyof typeof phaseLabel;
