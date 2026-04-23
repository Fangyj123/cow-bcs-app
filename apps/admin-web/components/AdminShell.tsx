"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode } from "react";
import { supabase } from "@/lib/supabase-browser";

export function AdminShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const links = [
    { href: "/dashboard", label: "仪表盘" },
    { href: "/dashboard/cows/new", label: "新增奶牛与上传图片" },
    { href: "/dashboard/scores", label: "评分记录" },
  ];

  return (
    <div className="container">
      <div className="nav">
        <div>
          <div className="badge">管理员后台</div>
          <h1 className="page-title">{title}</h1>
          {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
        </div>
        <button className="btn danger" onClick={handleLogout}>
          退出登录
        </button>
      </div>

      <div className="nav-links" style={{ marginBottom: 24 }}>
        {links.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="btn"
            style={{
              background: pathname === item.href ? "#111827" : "#e5e7eb",
              color: pathname === item.href ? "#fff" : "#111827",
            }}
          >
            {item.label}
          </Link>
        ))}
      </div>

      {children}
    </div>
  );
}
