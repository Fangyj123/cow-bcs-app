"use client";

import Link from "next/link";
import { ReactNode } from "react";
import { supabase } from "@/lib/supabase-browser";

type Props = {
  title: string;
  subtitle?: string;
  children: ReactNode;
};

export function AdminShell({ title, subtitle, children }: Props) {
  async function handleLogout() {
    await supabase.auth.signOut();
    window.location.href = "/";
  }

  return (
    <div style={{ minHeight: "100vh", background: "#f7f8fa" }}>
      <aside
        style={{
          width: 240,
          position: "fixed",
          left: 0,
          top: 0,
          bottom: 0,
          background: "#111827",
          color: "#fff",
          padding: 24,
        }}
      >
        <h2 style={{ marginTop: 0, marginBottom: 24 }}>管理员后台</h2>

        <nav style={{ display: "grid", gap: 12 }}>
          <Link href="/dashboard" style={{ color: "#fff", textDecoration: "none" }}>
            仪表盘
          </Link>
          <Link href="/dashboard/scores" style={{ color: "#fff", textDecoration: "none" }}>
            评分结果
          </Link>
          <Link href="/dashboard/review" style={{ color: "#fff", textDecoration: "none" }}>
            争议复核
          </Link>
        </nav>

        <div style={{ height: 24 }} />

        <button
          onClick={handleLogout}
          style={{
            background: "#ef4444",
            color: "#fff",
            border: "none",
            padding: "10px 14px",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          退出登录
        </button>
      </aside>

      <main style={{ marginLeft: 240, padding: 24 }}>
        <div className="card">
          <h1 style={{ marginTop: 0 }}>{title}</h1>
          {subtitle ? <p className="muted">{subtitle}</p> : null}
        </div>

        <div style={{ height: 20 }} />
        {children}
      </main>
    </div>
  );
}