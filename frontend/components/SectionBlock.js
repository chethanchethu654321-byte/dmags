"use client";

export default function SectionBlock({ title, children, rightSlot }) {
  return (
    // min-w-0: as a grid/flex child this section defaults to min-width:auto, so
    // wide content (e.g. the employee table) stretched it past the mobile
    // viewport instead of letting the inner overflow-auto scroll (QA-006).
    <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
        {rightSlot}
      </div>
      {children}
    </section>
  );
}
