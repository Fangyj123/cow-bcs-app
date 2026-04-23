"use client";

import { useEffect, useState } from "react";
import { AdminShell } from "@/components/AdminShell";
import { supabase } from "@/lib/supabase-browser";
import type { ScoreRow } from "@/lib/types";

export default function ScoresPage() {
  const [rows, setRows] = useState<ScoreRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const { data } = await supabase
        .from("scores")
        .select(`
          id,
          score,
          notes,
          created_at,
          cows ( ear_tag, display_name ),
          profiles!scores_expert_id_fkey ( email, full_name )
        `)
        .order("created_at", { ascending: false });

      setRows((data as ScoreRow[]) || []);
      setLoading(false);
    }

    load();
  }, []);

  return (
    <AdminShell title="评分记录" subtitle="查看所有专家已提交的人工体况评分。">
      <div className="card">
        {loading ? (
          <p>加载中...</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>耳标号</th>
                <th>奶牛名称</th>
                <th>专家</th>
                <th>分数</th>
                <th>备注</th>
                <th>提交时间</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.cows?.ear_tag || "-"}</td>
                  <td>{row.cows?.display_name || "-"}</td>
                  <td>{row.profiles?.full_name || row.profiles?.email || "-"}</td>
                  <td>{Number(row.score).toFixed(2)}</td>
                  <td>{row.notes || "-"}</td>
                  <td>{new Date(row.created_at).toLocaleString()}</td>
                </tr>
              ))}
              {!rows.length ? (
                <tr>
                  <td colSpan={6} className="muted">暂无评分记录</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        )}
      </div>
    </AdminShell>
  );
}
