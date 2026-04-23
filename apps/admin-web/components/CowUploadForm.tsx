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

  async function uploadOneFile(cowId: string, viewType: ViewKey, file: File, userId: string) {
    const ext = file.name.split(".").pop() || "jpg";
    const safeEarTag = earTag.trim().replace(/[^\w-]/g, "_");
    const filePath = `${safeEarTag}/${viewType}-${Date.now()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("cow-images")
      .upload(filePath, file, {
        cacheControl: "3600",
        upsert: true,
      });

    if (uploadError) throw uploadError;

    const { error: imageError } = await supabase.from("cow_images").upsert({
      cow_id: cowId,
      view_type: viewType,
      storage_path: filePath,
      uploaded_by: userId,
    }, {
      onConflict: "cow_id,view_type",
    });

    if (imageError) throw imageError;
  }

  async function handleSubmit() {
    setSubmitting(true);
    setError("");
    setMessage("");

    try {
      const requiredViews: ViewKey[] = ["left", "right", "top", "rear_top"];
      for (const key of requiredViews) {
        if (!files[key]) {
          throw new Error(`请上传${viewLabels[key]}图片`);
        }
      }

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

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
      } else {
        const { data: newCow, error: cowError } = await supabase
          .from("cows")
          .insert({
            ear_tag: earTag.trim(),
            display_name: displayName.trim() || null,
            breed: breed.trim() || null,
            created_by: user.id,
          })
          .select("id")
          .single();

        if (cowError) throw cowError;
        cowId = newCow.id;
      }

      for (const viewType of ["left", "right", "top", "rear_top"] as ViewKey[]) {
        const file = files[viewType];
        if (!file) continue;
        await uploadOneFile(cowId!, viewType, file, user.id);
      }

      setMessage("上传成功，奶牛和四视角图片已写入数据库。");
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
            <label className="label">{viewLabels[key]}图片 *</label>
            <input type="file" accept="image/*" onChange={(e) => onFileChange(key, e)} />
            {previews[key] ? (
              <div style={{ marginTop: 12 }}>
                <img src={previews[key]} alt={key} />
              </div>
            ) : (
              <p className="muted" style={{ marginTop: 12 }}>未选择图片</p>
            )}
          </div>
        ))}
      </div>

      <div style={{ height: 20 }} />

      {message ? <p className="success">{message}</p> : null}
      {error ? <p className="error">{error}</p> : null}

      <button className="btn" onClick={handleSubmit} disabled={submitting}>
        {submitting ? "上传中..." : "保存奶牛并上传四视角图片"}
      </button>
    </div>
  );
}
