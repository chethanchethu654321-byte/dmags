"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/DashboardShell";
import SectionBlock from "@/components/SectionBlock";
import FeedbackBanner from "@/components/FeedbackBanner";
import { apiRequest } from "@/lib/api";

const EXIT_TYPES = ["Resignation", "Termination", "EndOfContract", "Other"];

export default function PeoplePage() {
  const [employees, setEmployees] = useState([]);
  const [selected, setSelected] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [taskForm, setTaskForm] = useState({ title: "", dueDate: "" });
  const [exitForm, setExitForm] = useState({ exitType: "Resignation", exitReason: "" });
  const [feedback, setFeedback] = useState({ message: "", type: "info" });
  const [includeExited, setIncludeExited] = useState(false);
  // Org chart: assigning a manager (PATCH /employees/:id/manager) and viewing
  // direct reports (GET /employees/:id/reports) previously had no UI.
  const [reports, setReports] = useState([]);
  const [managerChoice, setManagerChoice] = useState("");

  const loadEmployees = async (withExited) => {
    const res = await apiRequest(`/employees?limit=100${withExited ? "&includeExited=true" : ""}`).catch(() => ({ data: [] }));
    setEmployees(res.data || []);
  };

  useEffect(() => {
    loadEmployees(includeExited);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [includeExited]);

  const openEmployee = async (emp) => {
    setSelected(emp);
    setManagerChoice(emp.managerId ? String(emp.managerId) : "");
    const [taskRes, reportRes] = await Promise.all([
      apiRequest(`/onboarding/tasks?employeeId=${emp._id}`).catch(() => ({ data: [] })),
      apiRequest(`/employees/${emp._id}/reports`).catch(() => ({ data: [] }))
    ]);
    setTasks(taskRes.data || []);
    setReports(reportRes.data || []);
  };

  const assignManager = async () => {
    if (!selected) return;
    try {
      await apiRequest(`/employees/${selected._id}/manager`, {
        method: "PATCH",
        body: JSON.stringify({ managerId: managerChoice || null })
      });
      await loadEmployees(includeExited);
      // reflect the change on the selected record and refresh its reports
      const updated = { ...selected, managerId: managerChoice || null };
      setSelected(updated);
      setFeedback({ message: managerChoice ? "Manager assigned." : "Manager cleared.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message || "Could not update the reporting manager.", type: "error" });
    }
  };

  const addTask = async () => {
    if (!selected || !taskForm.title.trim()) return;
    try {
      await apiRequest("/onboarding/tasks", {
        method: "POST",
        body: JSON.stringify({
          employeeId: selected._id,
          title: taskForm.title.trim(),
          ...(taskForm.dueDate ? { dueDate: taskForm.dueDate } : {})
        })
      });
      setTaskForm({ title: "", dueDate: "" });
      await openEmployee(selected);
      setFeedback({ message: "Onboarding task added.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    }
  };

  const toggleTask = async (task) => {
    try {
      await apiRequest(`/onboarding/tasks/${task._id}/status`, {
        method: "PUT",
        body: JSON.stringify({ status: task.status === "Done" ? "Pending" : "Done" })
      });
      await openEmployee(selected);
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    }
  };

  const offboard = async () => {
    if (!selected) return;
    if (!window.confirm(`Offboard ${selected.userId?.name || selected.employeeCode}? This disables their login and frees a seat.`)) {
      return;
    }
    try {
      await apiRequest(`/employees/${selected._id}/offboard`, {
        method: "POST",
        body: JSON.stringify(exitForm)
      });
      setSelected(null);
      await loadEmployees(includeExited);
      setFeedback({ message: "Employee offboarded; login disabled and seat reclaimed.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    }
  };

  return (
    <DashboardShell
      title="People lifecycle"
      description="Onboard new hires with checklists and offboard leavers (disables login, revokes sessions, frees a seat)."
      allowedRoles={["Admin", "HR"]}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/hr" }, { label: "People" }]}
    >
      <div className="space-y-6">
        <FeedbackBanner message={feedback.message} type={feedback.type} />

        <div className="grid gap-6 lg:grid-cols-[minmax(0,320px)_1fr]">
          <SectionBlock
            title="Employees"
            rightSlot={
              <label className="flex items-center gap-1 text-xs text-slate-500">
                <input type="checkbox" checked={includeExited} onChange={(e) => setIncludeExited(e.target.checked)} />
                Show exited
              </label>
            }
          >
            <div className="max-h-[28rem] space-y-1 overflow-y-auto">
              {employees.map((e) => (
                <button
                  key={e._id}
                  onClick={() => openEmployee(e)}
                  className={`block w-full rounded px-3 py-2 text-left text-xs ${
                    selected?._id === e._id ? "bg-slate-900 text-white" : "hover:bg-slate-100"
                  }`}
                >
                  <span className="font-medium">{e.userId?.name || e.employeeCode}</span>
                  <span className={selected?._id === e._id ? "text-slate-300" : "text-slate-500"}>
                    {" "}
                    · {e.employeeCode}
                    {e.status === "Exited" ? " · Exited" : ""}
                  </span>
                </button>
              ))}
              {!employees.length ? <p className="text-xs text-slate-500">No employees.</p> : null}
            </div>
          </SectionBlock>

          <div className="space-y-6">
            {!selected ? (
              <SectionBlock title="Select an employee">
                <p className="text-xs text-slate-500">Choose an employee to manage onboarding tasks or offboarding.</p>
              </SectionBlock>
            ) : (
              <>
                <SectionBlock title={`Onboarding — ${selected.userId?.name || selected.employeeCode}`}>
                  <div className="flex flex-wrap gap-2">
                    <input
                      className="flex-1 rounded border p-2 text-xs"
                      placeholder="Task title (e.g. Sign NDA)"
                      value={taskForm.title}
                      onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                    />
                    <input
                      type="date"
                      className="rounded border p-2 text-xs"
                      value={taskForm.dueDate}
                      onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })}
                    />
                    <button className="rounded bg-slate-900 px-3 py-2 text-xs text-white" onClick={addTask}>
                      Add task
                    </button>
                  </div>
                  <ul className="mt-3 space-y-1">
                    {tasks.map((t) => (
                      <li key={t._id} className="flex items-center justify-between rounded border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs">
                        <label className="flex items-center gap-2">
                          <input type="checkbox" checked={t.status === "Done"} onChange={() => toggleTask(t)} />
                          <span className={t.status === "Done" ? "text-slate-500 line-through" : "text-slate-800"}>{t.title}</span>
                        </label>
                        {t.dueDate ? <span className="text-slate-500">due {new Date(t.dueDate).toLocaleDateString()}</span> : null}
                      </li>
                    ))}
                    {!tasks.length ? <li className="text-xs text-slate-500">No onboarding tasks yet.</li> : null}
                  </ul>
                </SectionBlock>

                <SectionBlock title="Reporting & team">
                  <label htmlFor="people-manager" className="mb-1 block text-xs font-medium text-slate-700">Reports to</label>
                  <div className="flex flex-wrap gap-2">
                    <select
                      id="people-manager"
                      className="min-w-0 flex-1 rounded border p-2 text-xs"
                      value={managerChoice}
                      onChange={(e) => setManagerChoice(e.target.value)}
                    >
                      <option value="">No manager</option>
                      {employees
                        .filter((e) => e._id !== selected._id)
                        .map((e) => (
                          <option key={e._id} value={e._id}>
                            {e.userId?.name || e.employeeCode}
                          </option>
                        ))}
                    </select>
                    <button className="rounded bg-slate-900 px-3 py-2 text-xs text-white" onClick={assignManager}>
                      Save manager
                    </button>
                  </div>

                  <p className="mt-4 text-xs font-medium text-slate-700">Direct reports ({reports.length})</p>
                  <ul className="mt-1 space-y-1">
                    {reports.length ? (
                      reports.map((r) => (
                        <li key={r._id} className="rounded border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs text-slate-800">
                          {r.userId?.name || r.employeeCode}
                          {r.designation ? <span className="text-slate-500"> · {r.designation}</span> : null}
                        </li>
                      ))
                    ) : (
                      <li className="text-xs text-slate-500">No direct reports.</li>
                    )}
                  </ul>
                </SectionBlock>

                {selected.status !== "Exited" ? (
                  <SectionBlock title="Offboard employee">
                    <p className="mb-2 text-xs text-slate-500">
                      Marks the employee as exited, disables their login, revokes active sessions, and frees a plan seat.
                    </p>
                    <div className="grid gap-2 md:grid-cols-2">
                      <select
                        className="rounded border p-2 text-xs"
                        value={exitForm.exitType}
                        onChange={(e) => setExitForm({ ...exitForm, exitType: e.target.value })}
                      >
                        {EXIT_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <input
                        className="rounded border p-2 text-xs"
                        placeholder="Reason (optional)"
                        value={exitForm.exitReason}
                        onChange={(e) => setExitForm({ ...exitForm, exitReason: e.target.value })}
                      />
                    </div>
                    <button className="mt-3 rounded bg-rose-700 px-4 py-2 text-xs text-white" onClick={offboard}>
                      Offboard employee
                    </button>
                  </SectionBlock>
                ) : (
                  <SectionBlock title="Offboarded">
                    <p className="text-xs text-slate-500">
                      This employee has exited{selected.exitDate ? ` on ${new Date(selected.exitDate).toLocaleDateString()}` : ""}.
                    </p>
                  </SectionBlock>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
