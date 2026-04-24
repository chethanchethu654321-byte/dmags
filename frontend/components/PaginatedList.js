"use client";

export default function PaginatedList({
  items = [],
  page = 1,
  pageSize = 5,
  onPrev,
  onNext,
  renderItem,
  emptyMessage = "No records found."
}) {
  return (
    <div>
      <div className="space-y-2">
        {items.length ? items.map((item) => renderItem(item)) : <p className="text-xs text-slate-500">{emptyMessage}</p>}
      </div>
      <div className="mt-2 flex gap-2">
        <button disabled={page === 1} className="rounded border px-2 py-1 text-xs disabled:opacity-40" onClick={onPrev}>
          Prev
        </button>
        <button disabled={items.length < pageSize} className="rounded border px-2 py-1 text-xs disabled:opacity-40" onClick={onNext}>
          Next
        </button>
      </div>
    </div>
  );
}
