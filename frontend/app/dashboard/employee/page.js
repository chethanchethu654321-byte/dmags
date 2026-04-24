"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/DashboardShell";
import SectionBlock from "@/components/SectionBlock";
import { getUser } from "@/lib/auth";
import { apiRequest } from "@/lib/api";
import { asApiList } from "@/lib/apiList";

export default function EmployeeDashboard() {
  const [employee, setEmployee] = useState(null);
  const [shifts, setShifts] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [reimbursements, setReimbursements] = useState([]);

  useEffect(() => {
    const user = getUser();
    if (!user) return;
    apiRequest("/employees")
      .then((response) => {
        const records = response?.data || [];
        const self = records.find((item) => item.userId?._id === user.id);
        setEmployee(self || null);
        return self;
      })
      .then((self) => {
        if (!self) return;
        return Promise.all([
          apiRequest("/shifts"),
          apiRequest("/leaves"),
          apiRequest("/reimbursements")
        ]).then(([allShifts, allLeaves, allReim]) => {
          setShifts(asApiList(allShifts).filter((item) => String(item.employeeId) === String(self._id)));
          setLeaves((allLeaves?.data || []).filter((item) => item.employeeId === self._id));
          setReimbursements(asApiList(allReim).filter((item) => String(item.employeeId) === String(self._id)));
        });
      })
      .catch(() => null);
  }, []);

  return (
    <DashboardShell title="Employee Dashboard">
      <div className="grid gap-4 xl:grid-cols-2">
        <SectionBlock title="My Profile">
          <p className="text-sm text-slate-600">{employee ? `Employee Code: ${employee.employeeCode}` : "Profile loading..."}</p>
        </SectionBlock>
        <SectionBlock title="My Shift Schedule">
          <p className="text-sm text-slate-600">Assigned shifts: {shifts.length}</p>
        </SectionBlock>
        <SectionBlock title="My Leaves">
          <p className="text-sm text-slate-600">Leave requests: {leaves.length}</p>
        </SectionBlock>
        <SectionBlock title="My Reimbursements">
          <p className="text-sm text-slate-600">Reimbursements: {reimbursements.length}</p>
        </SectionBlock>
      </div>
    </DashboardShell>
  );
}
