"use client";

export default function FeedbackBanner({ message, type = "info" }) {
  if (!message) return null;
  const tone =
    type === "error"
      ? "border-rose-300 bg-rose-50 text-rose-700"
      : type === "success"
        ? "border-emerald-300 bg-emerald-50 text-emerald-700"
        : "border-slate-300 bg-slate-50 text-slate-700";
  return <div className={`rounded border px-3 py-2 text-xs ${tone}`}>{message}</div>;
}
