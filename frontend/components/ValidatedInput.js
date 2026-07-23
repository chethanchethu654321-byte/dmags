"use client";

let uid = 0;

export default function ValidatedInput({
  value,
  onChange,
  placeholder,
  type = "text",
  error = "",
  className = "",
  ...props
}) {
  // date/time inputs never render a placeholder, so these controls had no
  // accessible name at all. Fall back to the placeholder text, and wire the
  // error message up so screen readers announce it (QA-008).
  const errorId = error ? `vi-err-${(uid = (uid + 1) % 100000)}` : undefined;
  return (
    <div className="space-y-1">
      <input
        type={type}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        aria-label={placeholder || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={errorId}
        className={`w-full rounded border p-2 text-xs ${error ? "border-rose-400 bg-rose-50" : "border-slate-300"} ${className}`}
        {...props}
      />
      {error ? <p id={errorId} className="text-[11px] text-rose-600">{error}</p> : null}
    </div>
  );
}
