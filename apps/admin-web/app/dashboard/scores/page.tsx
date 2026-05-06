"use client";

import { useCallback, useEffect, useState } from "react";
import { AdminShell } from "@/components/AdminShell";
import { supabase } from "@/lib/supabase-browser";
import type { ScoreSummaryRow } from "@/lib/types";

async function withRetry<T>(fn: () => Promise<{ data: T | null; error: any }>, maxRetries = 3) {
  let lastError: any;
  for (let i = 0; i < maxRetries; i++) {
    try {
      const { data, error } = await fn();
      if (!error) return { data, error: null };
      lastError = error;
    } catch (e) {
      lastError = e;
    }
    if (i < maxRetries - 1) {
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  return { data: null as T, error: lastError };
}

function fmtScore(v: number | null) {
  return v == null ? "-" : Number(v).toFixed(2);
}

function fmtTime(v: string | null) {
  return v ? new Date(v).toLocaleString() : "-";
}

function exportToCsv(rows: ScoreSummaryRow[]) {
  const headers = [
    "耳标号",
    "评分时间",
    "专家1",
    "专家2",
    "专家3",
    "中位数",
    "平均后四舍五入到最近0.25",
    "是否争议样本",
  ];

  const csvRows = rows.map((row) => [
    row.ear_tag,
    fmtTime(row.latest_scored_at),
    fmtScore(row.expert1_score),
    fmtScore(row.expert2_score),
    fmtScore(row.expert3_score),
    fmtScore(row.median_score),
    fmtScore(row.rounded_avg_score),
    row.is_disputed ? "是" : "否",
  ]);

  const escapeCsv = (value: string) => {
    const v = String(value ?? "");
    if (v.includes(",") || v.includes('"') || v.includes("\n")) {
      return `"${v.replace(/"/g, '""')}"`;
    }
    return v;
  };

  const csvContent = [headers, ...csvRows]
    .map((row) => row.map((cell) => escapeCsv(cell)).join(","))
    .join("\n");

  const blob = new Blob(["﻿" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `score-summary-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function ScoresPage() {
  const [rows, setRows] = useState<ScoreSummaryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionMsg, setActionMsg] = useState("");

  const load = useCallback(async () => {
    setActionMsg("");
    const { data, error } = await supabase
      .from("current_round_score_summary")
      .select("*")
      .order("ear_tag", { ascending: true });

    if (error) {
      setLoadError(error.message);
    } else {
      setRows((data as ScoreSummaryRow[]) || []);
      setLoadError("");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleDeleteScore(
    cowId: string,
    earTag: string,
    expertOrder: number,
    roundNo: number
  ) {
    setActionMsg("");
    const ok = window.confirm(
      `确定删除耳标号 ${earTag} 的专家${expertOrder}评分（第 ${roundNo} 轮）吗？`
    );
    if (!ok) return;

    const { error } = await withRetry(() =>
      supabase.rpc("delete_expert_score", {
        p_cow_id: cowId,
        p_expert_order: expertOrder,
        p_round_no: roundNo,
      })
    );

    if (error) {
      setActionMsg(`删除失败：${error.message}`);
    } else {
      setActionMsg(`已删除耳标号 ${earTag} 专家${expertOrder}的评分。`);
      await load();
    }
  }

  return (
    <AdminShell
      title="评分结果"
      subtitle="按每头奶牛当前轮次汇总展示三位专家评分、中位数、平均四舍五入值和争议状态。点击 × 可删除单个专家评分。"
    >
      <div className="card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <h2 style={{ marginTop: 0, marginBottom: 0 }}>当前轮评分结果</h2>
          <button className="btn" onClick={() => exportToCsv(rows)} disabled={!rows.length}>
            导出 CSV
          </button>
        </div>

        <div style={{ height: 16 }} />

        {actionMsg ? (
          <p className={actionMsg.startsWith("删除失败") ? "error" : "success"}>{actionMsg}</p>
        ) : null}

        {loading ? (
          <p>加载中...</p>
        ) : loadError ? (
          <p className="error">查询失败：{loadError}</p>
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
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const scoreColumns = [
                  { order: 1, value: row.expert1_score },
                  { order: 2, value: row.expert2_score },
                  { order: 3, value: row.expert3_score },
                ];

                return (
                  <tr key={`${row.cow_id}-${row.round_no}`}>
                    <td>{row.ear_tag}</td>
                    <td>{fmtTime(row.latest_scored_at)}</td>
                    {scoreColumns.map((sc) => (
                      <td key={sc.order}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <span>{fmtScore(sc.value)}</span>
                          {sc.value != null && (
                            <button
                              onClick={() =>
                                handleDeleteScore(row.cow_id, row.ear_tag, sc.order, row.round_no)
                              }
                              title={`删除专家${sc.order}评分`}
                              style={{
                                background: "none",
                                border: "none",
                                color: "#ef4444",
                                cursor: "pointer",
                                fontSize: 16,
                                lineHeight: 1,
                                padding: "0 2px",
                              }}
                            >
                              ×
                            </button>
                          )}
                        </span>
                      </td>
                    ))}
                    <td>{fmtScore(row.median_score)}</td>
                    <td>{fmtScore(row.rounded_avg_score)}</td>
                    <td>{row.is_disputed ? "是" : "否"}</td>
                  </tr>
                );
              })}

              {!rows.length ? (
                <tr>
                  <td colSpan={8} className="muted">
                    暂无评分结果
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
