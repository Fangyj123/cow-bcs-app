"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase-browser";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function checkUser() {
      const { data, error } = await supabase.auth.getUser();
      const user = data?.user;

      if (error || !user) {
        router.replace("/login");
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      if (!profile || profile.role !== "admin") {
        await supabase.auth.signOut();
        router.replace("/login");
        return;
      }

      if (mounted) setReady(true);
    }

    checkUser();
    return () => {
      mounted = false;
    };
  }, [router]);

  if (!ready) {
    return <div className="container"><div className="card">正在校验管理员权限...</div></div>;
  }

  return <>{children}</>;
}
