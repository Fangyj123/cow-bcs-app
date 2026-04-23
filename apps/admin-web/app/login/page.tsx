"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { supabase } from "@/lib/supabase-browser";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("admin@example.com");
  const [password, setPassword] = useState("123456");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin() {
    setLoading(true);
    setError("");

    try {
      const { data, error: loginError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (loginError) throw loginError;

      const userId = data.user?.id;
      if (!userId) throw new Error("登录失败，未获取到用户信息");

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .single();

      if (profileError) throw profileError;
      if (profile.role !== "admin") throw new Error("当前账号没有管理员权限");

      router.replace("/dashboard");
    } catch (e) {
      setError(e instanceof Error ? e.message : "登录失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="container" style={{ maxWidth: 520, minHeight: "100vh", display: "flex", alignItems: "center" }}>
      <div className="card" style={{ width: "100%" }}>
        <div className="badge">管理员登录</div>
        <h1 className="page-title">奶牛体况评分后台</h1>
        <p className="page-subtitle">登录后可上传奶牛四视角图片并查看专家打分记录。</p>

        <div style={{ height: 24 }} />

        <label className="label">邮箱</label>
        <input className="input" value={email} onChange={(e) => setEmail(e.target.value)} />

        <div style={{ height: 16 }} />

        <label className="label">密码</label>
        <input
          className="input"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        <div style={{ height: 16 }} />

        {error ? <p className="error">{error}</p> : null}

        <button className="btn" style={{ width: "100%" }} onClick={handleLogin} disabled={loading}>
          {loading ? "登录中..." : "登录"}
        </button>
      </div>
    </div>
  );
}
