"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getUser, roleRoutes } from "@/lib/auth";

export default function DashboardEntry() {
  const router = useRouter();
  useEffect(() => {
    const user = getUser();
    if (!user) {
      router.replace("/login");
      return;
    }
    router.replace(roleRoutes[user.role] || "/login");
  }, [router]);
  return null;
}
