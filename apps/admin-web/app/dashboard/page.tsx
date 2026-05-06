"use client";

import { useCallback, useEffect, useState } from "react";
import { AdminShell } from "@/components/AdminShell";
import { DashboardCards } from "@/components/DashboardCards";
import { CowUploadForm } from "@/components/CowUploadForm";
import { BatchFolderUpload } from "@/components/BatchFolderUpload";
import { supabase } from "@/lib/supabase-browser";
import type { Cow } from "@/lib/types";

// 遇到 auth 锁竞争等瞬时错误时自动重试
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

function getUniqueViewCount(cow: Cow) {
  const views = new Set((cow.cow_images || []).map((item) => item.view_type));
  return views.size;
}

export default function DashboardPage() {
  const [counts, setCounts] = useState({ cows: 0, images: 0, scores: 0 });
  const [latestCows, setLatestCows] = useState<Cow[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setActionMessage("");
    setActionError("");

    const [{ count: cows }, { count: images }, { count: scores }, latestCowRes] = await Promise.all([
      supabase.from("cows").select("*", { count: "exact", head: true }),
      supabase.from("cow_images").select("*", { count: "exact", head: true }),
      supabase.from("scores").select("*", { count: "exact", head: true }),
      supabase
        .from("cows")
        .select(`
          id,
          ear_tag,
          display_name,
          breed,
          is_active,
          created_at,
          cow_images (
            id,
            view_type,
            storage_path
          )
        `)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    setCounts({
      cows: cows || 0,
      images: images || 0,
      scores: scores || 0,
    });

    setLatestCows((latestCowRes.data as Cow[]) || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function deleteCowWithAssets(cow: Cow) {
    setActionMessage("");
    setActionError("");

    try {
      const ok = window.confirm(
        `确定删除耳标号 ${cow.ear_tag} 吗？\n删除后该奶牛在专家端将不再显示，相关评分记录也会同步删除。`
      );
      if (!ok) return;

      // 先删 storage 文件，再删奶牛（级联删除 cow_images 和 scores）
      const paths =
        cow.cow_images?.map((item) => item.storage_path).filter(Boolean) || [];

      if (paths.length) {
        const { error: storageError } = await withRetry(() =>
          supabase.storage.from("cow-images").remove(paths)
        );
        if (storageError) {
          setActionError(`删除图片文件失败：${storageError.message}，请重试`);
          return;
        }
      }

      const { error: cowDeleteError } = await withRetry(() =>
        supabase.from("cows").delete().eq("id", cow.id)
      );

      if (cowDeleteError) throw cowDeleteError;

      setActionMessage(`耳标号 ${cow.ear_tag} 已删除。`);
      await load();
    } catch (e: any) {
      const msg = e?.message || e?.error_description || e?.details || e?.hint || JSON.stringify(e);
      setActionError(msg || "删除失败，请重试");
    }
  }

  return (
    <AdminShell title="仪表盘" subtitle="支持单头上传、批量文件夹上传、删除记录和查看统计信息。">
      <DashboardCards cowsCount={counts.cows} imageCount={counts.images} scoreCount={counts.scores} />

      <div style={{ height: 20 }} />

      <CowUploadForm />

      <div style={{ height: 20 }} />

      <BatchFolderUpload />

      <div style={{ height: 20 }} />

      <div className="card">
        <h2 style={{ marginTop: 0 }}>已录入奶牛管理</h2>
        <p className="muted">
          删除后会同步删除该奶牛的四视角记录和评分记录，专家端将不再看到这头奶牛。
        </p>

        {actionMessage ? <p className="success">{actionMessage}</p> : null}
        {actionError ? <p className="error">{actionError}</p> : null}

        {loading ? (
          <p>加载中...</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>耳标号</th>
                <th>展示名</th>
                <th>品种</th>
                <th>视角完整性</th>
                <th>创建时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {latestCows.map((cow) => {
                const viewCount = getUniqueViewCount(cow);
                const isComplete = viewCount === 4;

                return (
                  <tr key={cow.id}>
                    <td>{cow.ear_tag}</td>
                    <td>{cow.display_name || "-"}</td>
                    <td>{cow.breed || "-"}</td>
                    <td>{isComplete ? "4/4 完整" : `${viewCount}/4 不完整`}</td>
                    <td>{new Date(cow.created_at).toLocaleString()}</td>
                    <td>
                      <button className="btn" onClick={() => deleteCowWithAssets(cow)}>
                        删除
                      </button>
                    </td>
                  </tr>
                );
              })}

              {!latestCows.length ? (
                <tr>
                  <td colSpan={6} className="muted">
                    暂无数据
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