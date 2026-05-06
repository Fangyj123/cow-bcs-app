"use client";

import { useEffect, useState } from "react";
import { AdminShell } from "@/components/AdminShell";
import { supabase } from "@/lib/supabase-browser";
import type { ScoreSummaryRow } from "@/lib/types";

function fmtScore(v: number | null) {
  return v == null ? "-" : Number(v).toFixed(2);
}

function fmtTime(v: string | null) {
  return v ? new Date(v).toLocaleString() : "-";
}

export default function ReviewPage() {
  const [rows, setRows] = useState<ScoreSummaryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    const { data } = await supabase
      .from("current_round_score_summary")
      .select("*")
      .eq("is_disputed", true)
      .order("latest_scored_at", { ascending: false });

    setRows((data as ScoreSummaryRow[]) || []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function handlePromote(cowId: string, earTag: string) {
    setMessage("");
    setError("");

    const ok = window.confirm(`确定将耳标号 ${earTag} 发起到下一轮复评吗？`);
    if (!ok) return;

    const { error } = await supabase.rpc("promote_cow_to_next_round", {
      target_cow_id: cowId,
    });

    if (error) {
      setError(error.message);
      return;
    }

    setMessage(`耳标号 ${earTag} 已发起下一轮复评。`);
    await load();
  }

  return (
    <AdminShell
      title="争议复核"
      subtitle="展示三位专家最大分差大于 0.5 的争议样本，并支持发起下一轮复评。"
    >
      <div className="card">
        {message ? <p className="success">{message}</p> : null}
        {error ? <p className="error">{error}</p> : null}

        {loading ? (
          <p>加载中...</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>耳标号</th>
                <th>评分时间</th>
                <th>专家1</th>
                <th>专家2</th>
                <th>专家3</th>
                <th>中位数</th>
                <th>平均后四舍五入到 0.25</th>
                <th>争议样本</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.cow_id}-${row.round_no}`}>
                  <td>{row.ear_tag}</td>
                  <td>{fmtTime(row.latest_scored_at)}</td>
                  <td>{fmtScore(row.expert1_score)}</td>
                  <td>{fmtScore(row.expert2_score)}</td>
                  <td>{fmtScore(row.expert3_score)}</td>
                  <td>{fmtScore(row.median_score)}</td>
                  <td>{fmtScore(row.rounded_avg_score)}</td>
                  <td>{row.is_disputed ? "是" : "否"}</td>
                  <td>
                    <button className="btn" onClick={() => handlePromote(row.cow_id, row.ear_tag)}>
                      发起复评
                    </button>
                  </td>
                </tr>
              ))}

              {!rows.length ? (
                <tr>
                  <td colSpan={9} className="muted">
                    当前没有争议样本
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        )}
      </div>
    </AdminShell>
  );
}