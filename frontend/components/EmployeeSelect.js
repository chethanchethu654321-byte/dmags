"use client";

/**
 * Consistent employee picker (F3): every "choose an employee" control uses this
 * dropdown instead of asking the user to paste a raw Employee ID. Mirrors
 * ValidatedInput's error affordance so validation still reads the same.
 */
export default function EmployeeSelect({
  value,
  onChange,
  employees = [],
  error = "",
  ariaLabel = "Employee",
  placeholder = "Select employee…"
}) {
  return (
    <div className="space-y-1">
      <select
        value={value}
        onChange={onChange}
        aria-label={ariaLabel}
        aria-invalid={error ? true : undefined}
        className={`w-full rounded border p-2 text-xs ${error ? "border-rose-400 bg-rose-50" : "border-slate-300"}`}
      >
        <option value="">{placeholder}</option>
        {employees.map((emp) => (
          <option key={emp._id} value={emp._id}>
            {emp.userId?.name || emp.employeeCode}
            {emp.employeeCode ? ` (${emp.employeeCode})` : ""}
          </option>
        ))}
      </select>
      {error ? <p className="text-[11px] text-rose-600">{error}</p> : null}
    </div>
  );
}
