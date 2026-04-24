"use client";

export default function ValidatedInput({
  value,
  onChange,
  placeholder,
  type = "text",
  error = "",
  className = "",
  ...props
}) {
  return (
    <div className="space-y-1">
      <input
        type={type}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className={`w-full rounded border p-2 text-xs ${error ? "border-rose-400 bg-rose-50" : "border-slate-300"} ${className}`}
        {...props}
      />
      {error ? <p className="text-[11px] text-rose-600">{error}</p> : null}
    </div>
  );
}
