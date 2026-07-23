"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/DashboardShell";
import SectionBlock from "@/components/SectionBlock";
import FeedbackBanner from "@/components/FeedbackBanner";
import { apiRequest, apiUpload, apiDownloadBlob } from "@/lib/api";

const CATEGORIES = ["ID", "Contract", "Resume", "Offer", "Certificate", "Other"];
const kb = (n) => `${Math.max(1, Math.round((Number(n) || 0) / 1024))} KB`;

export default function DocumentsPage() {
  const [employees, setEmployees] = useState([]);
  const [docs, setDocs] = useState([]);
  const [form, setForm] = useState({ category: "Other", employeeId: "" });
  const [file, setFile] = useState(null);
  const [feedback, setFeedback] = useState({ message: "", type: "info" });
  const [busy, setBusy] = useState(false);

  const loadDocs = async () => {
    const res = await apiRequest("/documents?limit=100").catch(() => ({ data: [] }));
    setDocs(res.data || []);
  };

  useEffect(() => {
    (async () => {
      const emp = await apiRequest("/employees?limit=100").catch(() => ({ data: [] }));
      setEmployees(emp.data || []);
      await loadDocs();
    })();
  }, []);

  const upload = async () => {
    if (!file) {
      setFeedback({ message: "Choose a file to upload.", type: "error" });
      return;
    }
    setBusy(true);
    setFeedback({ message: "", type: "info" });
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("category", form.category);
      if (form.employeeId) fd.append("employeeId", form.employeeId);
      await apiUpload("/documents", fd);
      setFile(null);
      await loadDocs();
      setFeedback({ message: "Document uploaded.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    } finally {
      setBusy(false);
    }
  };

  const download = async (d) => {
    try {
      const blob = await apiDownloadBlob(`/documents/${d._id}/download`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = d.fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    }
  };

  const remove = async (id) => {
    if (!window.confirm("Delete this document? This cannot be undone.")) return;
    try {
      await apiRequest(`/documents/${id}`, { method: "DELETE" });
      await loadDocs();
      setFeedback({ message: "Document deleted.", type: "success" });
    } catch (e) {
      setFeedback({ message: e.message, type: "error" });
    }
  };

  const empLabel = (id) => {
    const e = employees.find((x) => String(x._id) === String(id));
    return e ? e.userId?.name || e.employeeCode : "";
  };

  return (
    <DashboardShell
      title="Documents"
      description="Securely store and retrieve employee documents — ID proofs, contracts, certificates, and more."
      allowedRoles={["Admin", "HR"]}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/hr" }, { label: "Documents" }]}
    >
      <div className="space-y-6">
        <FeedbackBanner message={feedback.message} type={feedback.type} />

        <SectionBlock title="Upload a document">
          <div className="grid gap-2 md:grid-cols-3">
            <select aria-label="Document category" className="rounded border p-2 text-sm" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select aria-label="Link document to employee" className="rounded border p-2 text-sm" value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}>
              <option value="">Not linked to an employee</option>
              {employees.map((e) => (
                <option key={e._id} value={e._id}>
                  {e.userId?.name || e.employeeCode}
                </option>
              ))}
            </select>
            <input
              type="file"
              aria-label="Choose a document to upload"
              accept=".pdf,.png,.jpg,.jpeg,.docx,.txt"
              className="text-xs"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500">Allowed: PDF, PNG, JPG, DOCX, TXT · max 10 MB.</p>
          <button className="mt-3 rounded bg-slate-900 px-4 py-2 text-xs text-white disabled:opacity-40" disabled={busy} onClick={upload}>
            {busy ? "Uploading…" : "Upload"}
          </button>
        </SectionBlock>

        <SectionBlock title="Stored documents">
          {docs.length ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2">File</th>
                    <th className="px-3 py-2">Category</th>
                    <th className="px-3 py-2">Employee</th>
                    <th className="px-3 py-2">Size</th>
                    <th className="px-3 py-2">Uploaded</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {docs.map((d) => (
                    <tr key={d._id} className="border-t border-slate-100">
                      <td className="px-3 py-2">{d.fileName}</td>
                      <td className="px-3 py-2">{d.category}</td>
                      <td className="px-3 py-2">{empLabel(d.employeeId) || "—"}</td>
                      <td className="px-3 py-2">{kb(d.size)}</td>
                      <td className="px-3 py-2">{new Date(d.createdAt).toLocaleDateString()}</td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex justify-end gap-2">
                          <button className="rounded border border-slate-300 px-2 py-1" onClick={() => download(d)}>
                            Download
                          </button>
                          <button className="rounded border border-rose-300 px-2 py-1 text-rose-600" onClick={() => remove(d._id)}>
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-slate-500">No documents yet.</p>
          )}
        </SectionBlock>
      </div>
    </DashboardShell>
  );
}
