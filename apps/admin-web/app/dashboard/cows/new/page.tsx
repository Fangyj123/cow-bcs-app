import { AdminShell } from "@/components/AdminShell";
import { CowUploadForm } from "@/components/CowUploadForm";

export default function NewCowPage() {
  return (
    <AdminShell
      title="新增奶牛与上传四视角图片"
      subtitle="管理员录入耳标号并上传左方、右方、正上方、后上方图片。"
    >
      <CowUploadForm />
    </AdminShell>
  );
}
