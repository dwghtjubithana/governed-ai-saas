"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AppLayout } from "@/components/AppLayout";

export default function DashboardPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/overview");
  }, [router]);

  return (
    <AppLayout>
      <div className="p-6">
        <p className="text-sm text-[var(--text-tertiary)]">Redirecting to overview...</p>
      </div>
    </AppLayout>
  );
}
