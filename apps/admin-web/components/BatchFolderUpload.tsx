"use client";

import { ChangeEvent, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase-browser";

type ViewKey = "left" | "right" | "top" | "rear_top";

type FolderUploadItem = {
  earTag: string;
  files: Partial<Record<ViewKey, File>>;
  ignoredCount: number;
};

const viewLabels: Record<ViewKey, string> = {
  left: "左方",
  right: "右方",
  top: "正上方",
  rear_top: "后上方",
};

/**
 * 严格文件名映射：
 * 仅识别以下四个 png 文件
 */
const strictFilenameToView: Record<string, ViewKey> = {
  "basicpoint.png": "top",
  "leftpoint.png": "left",
  "topbackpoint.png": "rear_top",
  "rightpoint.png": "right",
};

function isPngFile(file: File) {
  return file.name.toLowerCase().endsWith(".png");
}

/**
 * 将 \ 统一转为 /，避免 Windows 下 webkitRelativePath 使用反斜杠导致解析失败
 */
function normalizePath(path: string): string {
  return path.replace(/\\/g, "/");
}

/**
 * 取"耳标号所在层"作为 earTag。
 *
 * 由于不同浏览器对 webkitRelativePath 的处理不一致：
 * - 有的返回相对于选中文件夹的路径：A000651/basicPoint.png
 * - 有的会把选中文件夹名也带上：test/A000651/basicPoint.png
 *
 * 统一策略：先规范化路径，再检查所有文件是否共享第一段路径。
 * 如果所有文件的第一段相同，说明第一段是选中文件夹名，耳标号应从第二段取。
 */
function parseEarTagFromPath(relativePath: string, skipFirstSegment: boolean): string | null {
  const parts = normalizePath(relativePath).split("/").filter(Boolean);
  const idx = skipFirstSegment ? 1 : 0;
  if (parts.length <= idx) return null;
  return parts[idx].trim();
}

/**
 * 严格识别文件名
 * 只允许：
 * basicPoint.png / leftPoint.png / topBackPoint.png / rightPoint.png
 * 大小写不敏感
 */
function inferViewTypeByStrictFilename(filename: string): ViewKey | null {
  const lower = filename.toLowerCase().trim();
  return strictFilenameToView[lower] || null;
}

/**
 * 解析整批文件：
 * 1. 只按第一层子文件夹归组
 * 2. 只识别 png
 * 3. 只识别四个目标文件名
 * 4. 同一视角若重复出现，只保留第一个，其他算忽略
 */
function parseFolderFiles(fileList: FileList): FolderUploadItem[] {
  const grouped = new Map<string, FolderUploadItem>();

  const fileEntries = Array.from(fileList).filter((f) => {
    const rp = (f as File & { webkitRelativePath?: string }).webkitRelativePath || "";
    return !!rp;
  });

  if (fileEntries.length === 0) return [];

  // 检测是否所有文件共享同一个第一段路径（即选中文件夹名被包含在路径中）
  const allFirstSegments = fileEntries.map((f) => {
    const rp = (f as File & { webkitRelativePath?: string }).webkitRelativePath || "";
    return normalizePath(rp).split("/").filter(Boolean)[0] || "";
  });
  const firstSegment = allFirstSegments[0];
  const skipFirst = allFirstSegments.length > 0 && allFirstSegments.every((s) => s === firstSegment);

  for (const file of fileEntries) {
    const relativePath =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || "";

    const earTag = parseEarTagFromPath(relativePath, skipFirst);
    if (!earTag) continue;

    if (!grouped.has(earTag)) {
      grouped.set(earTag, {
        earTag,
        files: {},
        ignoredCount: 0,
      });
    }

    const row = grouped.get(earTag)!;

    // 只接受 png
    if (!isPngFile(file)) {
      row.ignoredCount += 1;
      continue;
    }

    // 严格按文件名识别视角
    const viewType = inferViewTypeByStrictFilename(file.name);

    // 不是四个目标文件名之一，忽略
    if (!viewType) {
      row.ignoredCount += 1;
      continue;
    }

    // 同一个视角若重复出现，只保留第一个
    if (row.files[viewType]) {
      row.ignoredCount += 1;
      continue;
    }

    row.files[viewType] = file;
  }

  return Array.from(grouped.values()).sort((a, b) => a.earTag.localeCompare(b.earTag));
}

async function uploadOneFile(
  earTag: string,
  cowId: string,
  viewType: ViewKey,
  file: File,
  userId: string,
  oldStoragePath?: string
) {
  const safeEarTag = earTag.trim().replace(/[^\w-]/g, "_");
  const filePath = `${safeEarTag}/${viewType}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}.png`;

  const { error: uploadError } = await supabase.storage
    .from("cow-images")
    .upload(filePath, file, {
      cacheControl: "3600",
      upsert: true,
      contentType: "image/png",
    });

  if (uploadError) throw uploadError;

  const { error: imageError } = await supabase
    .from("cow_images")
    .upsert(
      {
        cow_id: cowId,
        view_type: viewType,
        storage_path: filePath,
        uploaded_by: userId,
      },
      {
        onConflict: "cow_id,view_type",
      }
    );

  if (imageError) throw imageError;

  // 清理旧的存储文件
  if (oldStoragePath && oldStoragePath !== filePath) {
    await supabase.storage
      .from("cow-images")
      .remove([oldStoragePath]);
  }
}

export function BatchFolderUpload() {
  const [previewRows, setPreviewRows] = useState<FolderUploadItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function handleFolderChange(event: ChangeEvent<HTMLInputElement>) {
    const files = event.target.files;
    if (!files) return;

    const rows = parseFolderFiles(files);
    setPreviewRows(rows);
    setMessage("");
    setError("");
  }

  const stats = useMemo(() => {
    const totalFolders = previewRows.length;
    let uploadableCount = 0;
    let skippedCount = 0;
    let ignoredTotal = 0;

    for (const row of previewRows) {
      const hasAllViews =
        !!row.files.left &&
        !!row.files.right &&
        !!row.files.top &&
        !!row.files.rear_top;

      if (hasAllViews) uploadableCount += 1;
      else skippedCount += 1;

      ignoredTotal += row.ignoredCount;
    }

    return {
      totalFolders,
      uploadableCount,
      skippedCount,
      ignoredTotal,
    };
  }, [previewRows]);

  async function handleUpload() {
    setSubmitting(true);
    setMessage("");
    setError("");

    try {
      const { data, error: authError } = await supabase.auth.getUser();
      const user = data?.user;

      if (authError || !user) throw new Error("请先登录管理员账号");

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      if (profileError) throw profileError;
      if (profile.role !== "admin") throw new Error("当前账号不是管理员");

      let successCount = 0;
      let skippedCount = 0;

      const uploadable: FolderUploadItem[] = [];
      for (const row of previewRows) {
        const hasAllViews =
          !!row.files.left &&
          !!row.files.right &&
          !!row.files.top &&
          !!row.files.rear_top;

        if (!hasAllViews) {
          skippedCount += 1;
          continue;
        }
        uploadable.push(row);
      }

      // 批量预查所有已存在的奶牛
      const earTags = uploadable.map((r) => r.earTag);
      const { data: existingCows } = await supabase
        .from("cows")
        .select("id, ear_tag")
        .in("ear_tag", earTags);

      const cowIdByEarTag = new Map<string, string>();
      for (const cow of existingCows || []) {
        cowIdByEarTag.set(cow.ear_tag, cow.id);
      }

      // 批量预查所有已有的 cow_images，避免每个文件单独查询
      const allCowIds = new Set<string>();
      for (const row of uploadable) {
        const existingId = cowIdByEarTag.get(row.earTag);
        if (existingId) allCowIds.add(existingId);
      }

      const oldImageByKey = new Map<string, string>();
      if (allCowIds.size > 0) {
        const { data: oldImages } = await supabase
          .from("cow_images")
          .select("cow_id, view_type, storage_path")
          .in("cow_id", Array.from(allCowIds));

        for (const img of oldImages || []) {
          oldImageByKey.set(`${img.cow_id}::${img.view_type}`, img.storage_path);
        }
      }

      // 为不存在的奶牛批量创建
      for (const row of uploadable) {
        if (!cowIdByEarTag.has(row.earTag)) {
          const { data: newCow, error: cowError } = await supabase
            .from("cows")
            .insert({
              ear_tag: row.earTag,
              display_name: null,
              breed: null,
              created_by: user.id,
              is_active: true,
            })
            .select("id")
            .single();

          if (cowError) throw cowError;
          cowIdByEarTag.set(row.earTag, newCow.id);
          allCowIds.add(newCow.id);
        }
      }

      // 并发上传：每批最多 3 头牛，每头牛 4 个视角并行
      const CONCURRENCY = 3;
      for (let i = 0; i < uploadable.length; i += CONCURRENCY) {
        const batch = uploadable.slice(i, i + CONCURRENCY);
        await Promise.all(
          batch.map(async (row) => {
            const cowId = cowIdByEarTag.get(row.earTag)!;
            await Promise.all(
              (["left", "right", "top", "rear_top"] as ViewKey[]).map(async (viewType) => {
                const file = row.files[viewType];
                if (!file) return;
                const oldPath = oldImageByKey.get(`${cowId}::${viewType}`);
                await uploadOneFile(row.earTag, cowId, viewType, file, user.id, oldPath);
              })
            );
          })
        );
        successCount += batch.length;
      }

      setMessage(`批量上传完成：成功 ${successCount} 头，跳过 ${skippedCount} 头。`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "批量上传失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>批量文件夹上传</h2>

      <p className="muted" style={{ lineHeight: 1.8 }}>
        请选择包含多个子文件夹的上一级文件夹。每个子文件夹名将作为耳标号。
        <br />
        仅上传 png 文件，并只识别以下 4 个文件名：
        <br />
        <strong>basicPoint.png</strong> → 正上方，
        <strong> leftPoint.png</strong> → 左方，
        <strong> topBackPoint.png</strong> → 后上方，
        <strong> rightPoint.png</strong> → 右方。
        <br />
        其他 png 文件和非 png 文件将自动忽略。
      </p>

      <input
        type="file"
        multiple
        {...({ webkitdirectory: "", directory: "" } as any)}
        onChange={handleFolderChange}
      />

      <div style={{ height: 18 }} />

      {previewRows.length ? (
        <div
          style={{
            background: "#f8fafc",
            border: "1px solid #e5e7eb",
            borderRadius: 12,
            padding: 16,
            marginBottom: 20,
            lineHeight: 1.9,
          }}
        >
          <div>检测到子文件夹数：{stats.totalFolders}</div>
          <div>可上传奶牛数：{stats.uploadableCount}</div>
          <div>缺图跳过数：{stats.skippedCount}</div>
          <div>被忽略文件总数：{stats.ignoredTotal}</div>
        </div>
      ) : null}

      {previewRows.length ? (
        <table className="table">
          <thead>
            <tr>
              <th>耳标号（子文件夹名）</th>
              <th>{viewLabels.left}</th>
              <th>{viewLabels.right}</th>
              <th>{viewLabels.top}</th>
              <th>{viewLabels.rear_top}</th>
              <th>忽略文件数</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            {previewRows.map((row) => {
              const hasAllViews =
                !!row.files.left &&
                !!row.files.right &&
                !!row.files.top &&
                !!row.files.rear_top;

              return (
                <tr key={row.earTag}>
                  <td>{row.earTag}</td>
                  <td>{row.files.left ? "√" : "×"}</td>
                  <td>{row.files.right ? "√" : "×"}</td>
                  <td>{row.files.top ? "√" : "×"}</td>
                  <td>{row.files.rear_top ? "√" : "×"}</td>
                  <td>{row.ignoredCount}</td>
                  <td>{hasAllViews ? "可上传" : "缺图，跳过"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}

      <div style={{ height: 16 }} />

      {message ? <p className="success">{message}</p> : null}
      {error ? <p className="error">{error}</p> : null}

      <button className="btn" onClick={handleUpload} disabled={submitting || !previewRows.length}>
        {submitting ? "批量上传中..." : "开始批量上传"}
      </button>
    </div>
  );
}