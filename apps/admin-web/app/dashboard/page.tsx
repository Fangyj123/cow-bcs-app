"use client";

import { useEffect, useState } from "react";
import { AdminShell } from "@/components/AdminShell";
import { DashboardCards } from "@/components/DashboardCards";
import { supabase } from "@/lib/supabase-browser";
import type { Cow } from "@/lib/types";

export default function DashboardPage() {
  const [counts, setCounts] = useState({ cows: 0, images: 0, scores: 0 });
  const [latestCows, setLatestCows] = useState<Cow[]>([]);

  useEffect(() => {
    async function load() {
      const [{ count: cows }, { count: images }, { count: scores }, latestCowRes] = await Promise.all([
        supabase.from("cows").select("*", { count: "exact", head: true }),
        supabase.from("cow_images").select("*", { count: "exact", head: true }),
        supabase.from("scores").select("*", { count: "exact", head: true }),
        supabase.from("cows").select("*").order("created_at", { ascending: false }).limit(8),
      ]);

      setCounts({
        cows: cows || 0,
        images: images || 0,
        scores: scores || 0,
      });

      setLatestCows((latestCowRes.data as Cow[]) || []);
    }

    load();
  }, []);

  return (
    <AdminShell title="仪表盘" subtitle="查看奶牛数量、图片数量和评分记录数量。">
      <DashboardCards cowsCount={counts.cows} imageCount={counts.images} scoreCount={counts.scores} />

      <div style={{ height: 20 }} />

      <div className="card">
        <h2 style={{ marginTop: 0 }}>最近录入的奶牛</h2>
        <table className="table">
          <thead>
            <tr>
              <th>耳标号</th>
              <th>展示名</th>
              <th>品种</th>
              <th>创建时间</th>
            </tr>
          </thead>
          <tbody>
            {latestCows.map((cow) => (
              <tr key={cow.id}>
                <td>{cow.ear_tag}</td>
                <td>{cow.display_name || "-"}</td>
                <td>{cow.breed || "-"}</td>
                <td>{new Date(cow.created_at).toLocaleString()}</td>
              </tr>
            ))}
            {!latestCows.length ? (
              <tr>
                <td colSpan={4} className="muted">暂无数据</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
