"use client";

import { useMemo, useState } from "react";

export default function KanbanBoard({ board = [], onMove }) {
  const [dragging, setDragging] = useState(null);

  const stageColumns = useMemo(() => board, [board]);

  return (
    <div className="grid gap-3 lg:grid-cols-3 xl:grid-cols-6">
      {stageColumns.map((column) => (
        <div
          key={column.stage}
          onDragOver={(event) => event.preventDefault()}
          onDrop={() => {
            if (dragging && dragging.from !== column.stage) {
              onMove?.(dragging.id, column.stage);
            }
            setDragging(null);
          }}
          className="min-h-[200px] rounded-lg border border-slate-200 bg-slate-50 p-2"
        >
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
            {column.stage} ({typeof column.totalCount === "number" ? column.totalCount : column.items?.length || 0})
          </h4>
          <div className="space-y-2">
            {(column.items || []).map((item) => (
              <div
                key={item._id}
                draggable
                onDragStart={() => setDragging({ id: item._id, from: column.stage })}
                className="cursor-move rounded border border-slate-200 bg-white p-2 text-xs shadow-sm"
              >
                <p className="font-medium text-slate-800">{item.fullName}</p>
                <p className="text-slate-500">{item.email}</p>
                <p className="font-mono text-[10px] text-slate-400" title="Use this in convert-to-employee or interviews">
                  ID: {item._id}
                </p>
                <p className="text-slate-500">AI Score: {item.aiScore}</p>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
