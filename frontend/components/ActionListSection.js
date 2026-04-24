"use client";

import PaginatedList from "@/components/PaginatedList";

export default function ActionListSection({
  formSlot,
  searchValue,
  onSearchChange,
  searchPlaceholder,
  items,
  page,
  pageSize,
  onPrev,
  onNext,
  renderItem,
  emptyMessage
}) {
  return (
    <div className="space-y-3">
      {formSlot}
      <input
        className="w-full rounded border p-2 text-xs"
        placeholder={searchPlaceholder}
        value={searchValue}
        onChange={onSearchChange}
      />
      <PaginatedList
        items={items}
        page={page}
        pageSize={pageSize}
        onPrev={onPrev}
        onNext={onNext}
        renderItem={renderItem}
        emptyMessage={emptyMessage}
      />
    </div>
  );
}
