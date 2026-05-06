"use client";

import { ChangeEvent, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase-browser";

type ViewKey = "left" | "right" | "top" | "rear_top";

const viewLabels: Record<ViewKey, string> = {
  left: "左方",
  right: "右方",
  top: "正上方",
  rear_top: "后上方",
};

type FileMap = Partial<Record<ViewKey, File>>;

export function CowUploadForm() {
  const [earTag, setEarTag] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [breed, setBreed] = useState("");
  const [files, setFiles] = useState<FileMap>({});
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const previews = useMemo(() => {
    const result: Partial<Record<ViewKey, string>> = {};
    (Object.keys(files) as ViewKey[]).forEach((key) => {
      const file = files[key];
      if (file) result[key] = URL.createObjectURL(file);
    });
    return result;
  }, [files]);

  function onFileChange(viewType: ViewKey, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setFiles((prev) => ({ ...prev, [viewType]: file }));
  }

  async function uploadOneFile(
    cowId: string,
    viewType: ViewKey,
    file: File,
    userId: string,
    currentEarTag: string
  ) {
    const safeEarTag = currentEarTag.trim().replace(/[^\w-]/g, "_");
    const filePath = `${safeEarTag}/${viewType}-${Date.now()}.png`;

    // 先查旧记录，以便后续清理旧存储文件
    const { data: oldImage } = await supabase
      .from("cow_images")
      .select("storage_path")
      .eq("cow_id", cowId)
      .eq("view_type", viewType)
      .maybeSingle();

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
    if (oldImage?.storage_path && oldImage.storage_path !== filePath) {
      await supabase.storage
        .from("cow-images")
        .remove([oldImage.storage_path]);
    }
  }

  async function handleSubmit() {
    setSubmitting(true);
    setError("");
    setMessage("");

    try {
      const selectedEntries = (Object.entries(files) as [ViewKey, File | undefined][])
        .filter(([, file]) => !!file);

      if (!earTag.trim()) {
        throw new Error("请填写耳标号");
      }

      if (!selectedEntries.length) {
        throw new Error("请至少选择一张 png 图片");
      }

      for (const [, file] of selectedEntries) {
        if (!file) continue;
        if (!file.name.toLowerCase().endsWith(".png")) {
          throw new Error("当前单张上传模式仅支持 png 格式");
        }
      }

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

      let cowId: string | null = null;

      const { data: existingCow, error: existingError } = await supabase
        .from("cows")
        .select("id")
        .eq("ear_tag", earTag.trim())
        .maybeSingle();

      if (existingError) throw existingError;

      if (existingCow?.id) {
        cowId = existingCow.id;

        const { error: updateCowError } = await supabase
          .from("cows")
          .update({
            display_name: displayName.trim() || null,
            breed: breed.trim() || null,
            is_active: true,
          })
          .eq("id", cowId);

        if (updateCowError) throw updateCowError;
      } else {
        const { data: newCow, error: cowError } = await supabase
          .from("cows")
          .insert({
            ear_tag: earTag.trim(),
            display_name: displayName.trim() || null,
            breed: breed.trim() || null,
            created_by: user.id,
            is_active: true,
          })
          .select("id")
          .single();

        if (cowError) throw cowError;
        cowId = newCow.id;
      }

      for (const viewType of ["left", "right", "top", "rear_top"] as ViewKey[]) {
        const file = files[viewType];
        if (!file) continue;
        await uploadOneFile(cowId!, viewType, file, user.id, earTag);
      }

      setMessage("保存成功。已支持单张上传、补传和覆盖更新对应视角图片。");
      setEarTag("");
      setDisplayName("");
      setBreed("");
      setFiles({});
    } catch (e) {
      setError(e instanceof Error ? e.message : "上传失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>单头奶牛上传 / 视角补传</h2>
      <p className="muted">
        该模式支持单头奶牛初次录入，也支持后续只补传某一个或某几个视角。
        仅支持 png 格式。
      </p>

      <div className="grid grid-2">
        <div>
          <label className="label">耳标号 *</label>
          <input
            className="input"
            placeholder="例如：A000123"
            value={earTag}
            onChange={(e) => setEarTag(e.target.value)}
          />
        </div>
        <div>
          <label className="label">奶牛展示名</label>
          <input
            className="input"
            placeholder="例如：17号牛"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </div>
      </div>

      <div style={{ height: 16 }} />

      <div>
        <label className="label">品种（可选）</label>
        <input
          className="input"
          placeholder="例如：荷斯坦"
          value={breed}
          onChange={(e) => setBreed(e.target.value)}
        />
      </div>

      <div style={{ height: 24 }} />

      <div className="grid grid-2">
        {(["left", "right", "top", "rear_top"] as ViewKey[]).map((key) => (
          <div key={key} className="preview-box">
            <label className="label">{viewLabels[key]}图片</label>
            <input type="file" accept=".png,image/png" onChange={(e) => onFileChange(key, e)} />
            {previews[key] ? (
              <div style={{ marginTop: 12 }}>
                <img src={previews[key]} alt={key} />
              </div>
            ) : (
              <p className="muted" style={{ marginTop: 12 }}>
                未选择图片
              </p>
            )}
          </div>
        ))}
      </div>

      <div style={{ height: 20 }} />

      {message ? <p className="success">{message}</p> : null}
      {error ? <p className="error">{error}</p> : null}

      <button className="btn" onClick={handleSubmit} disabled={submitting}>
        {submitting ? "保存中..." : "保存奶牛并上传 / 补传图片"}
      </button>
    </div>
  );
}