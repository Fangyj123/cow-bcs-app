import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "奶牛体况评分管理后台",
  description: "管理员后台：上传奶牛四视角图片、查看专家评分记录",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
