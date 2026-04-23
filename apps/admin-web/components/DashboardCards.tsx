export function DashboardCards({
  cowsCount,
  imageCount,
  scoreCount,
}: {
  cowsCount: number;
  imageCount: number;
  scoreCount: number;
}) {
  const items = [
    { label: "奶牛总数", value: cowsCount },
    { label: "已上传图片数", value: imageCount },
    { label: "评分记录数", value: scoreCount },
  ];

  return (
    <div className="grid grid-3">
      {items.map((item) => (
        <div className="card" key={item.label}>
          <div className="muted" style={{ marginBottom: 8 }}>{item.label}</div>
          <div style={{ fontSize: 36, fontWeight: 800 }}>{item.value}</div>
        </div>
      ))}
    </div>
  );
}
