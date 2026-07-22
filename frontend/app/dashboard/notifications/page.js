"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/DashboardShell";
import SectionBlock from "@/components/SectionBlock";
import FeedbackBanner from "@/components/FeedbackBanner";
import { apiRequest } from "@/lib/api";

export default function NotificationsPage() {
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [feedback, setFeedback] = useState({ message: "", type: "info" });

  const load = async () => {
    try {
      const res = await apiRequest("/notifications?limit=50");
      setItems(res.data || []);
      setUnread(res.unread || 0);
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id) => {
    try {
      await apiRequest(`/notifications/${id}/read`, { method: "POST" });
      await load();
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    }
  };

  const markAll = async () => {
    try {
      await apiRequest("/notifications/read-all", { method: "POST" });
      await load();
      setFeedback({ message: "All caught up.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    }
  };

  return (
    <DashboardShell
      title="Notifications"
      description="Your in-app alerts across recruiting, leave, and billing."
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/admin" }, { label: "Notifications" }]}
    >
      <div className="space-y-4">
        <FeedbackBanner message={feedback.message} type={feedback.type} />
        <SectionBlock
          title={`Notifications${unread ? ` · ${unread} unread` : ""}`}
          rightSlot={
            unread ? (
              <button className="text-xs font-semibold text-indigo-600" onClick={markAll}>
                Mark all read
              </button>
            ) : null
          }
        >
          {items.length ? (
            <ul className="space-y-2">
              {items.map((n) => (
                <li
                  key={n._id}
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    n.readAt ? "border-slate-100 bg-white" : "border-indigo-100 bg-indigo-50/60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-800">{n.title}</p>
                      {n.body ? <p className="mt-0.5 text-slate-600">{n.body}</p> : null}
                      <p className="mt-1 text-[11px] text-slate-400">{new Date(n.createdAt).toLocaleString()}</p>
                    </div>
                    {!n.readAt ? (
                      <button className="shrink-0 text-[11px] font-semibold text-indigo-600" onClick={() => markRead(n._id)}>
                        Mark read
                      </button>
                    ) : null}
                  </div>
                  {n.link ? (
                    <a href={n.link} className="mt-1 inline-block text-[11px] font-semibold text-indigo-600">
                      Open →
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">No notifications yet.</p>
          )}
        </SectionBlock>
      </div>
    </DashboardShell>
  );
}
