"use client";

import { useEffect, useState } from "react";

type Template = { id: string; name: string; fields: string[] };

export default function Home() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [rawInput, setRawInput] = useState("");
  const [result, setResult] = useState<{ id: string; extracted: Record<string, string> } | null>(null);
  const [loading, setLoading] = useState(false);

  // ฟอร์มอัปโหลด template ใหม่
  const [tplName, setTplName] = useState("");
  const [tplFile, setTplFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pretagged, setPretagged] = useState(false);

  const loadTemplates = () => {
    fetch("/api/templates").then((r) => r.json()).then(setTemplates);
  };

  useEffect(() => {
    loadTemplates();
  }, []);

  const uploadTemplate = async () => {
    if (!tplName || !tplFile) return alert("กรอกชื่อฟอร์มและแนบไฟล์ก่อน");
    setUploading(true);
    const form = new FormData();
    form.append("name", tplName);
    form.append("file", tplFile);
    form.append("pretagged", pretagged ? "true" : "false");
    const res = await fetch("/api/templates", { method: "POST", body: form });
    const data = await res.json();
    setUploading(false);
    if (data.error) return alert(data.error);
    alert(`สำเร็จ พบ tag ${data.fields.length} จุด: ${data.fields.join(", ")}`);
    setTplName("");
    setTplFile(null);
    loadTemplates();
  };

  const generate = async () => {
    if (!templateId || !rawInput) return alert("เลือกฟอร์มและกรอกเนื้อหาก่อน");
    setLoading(true);
    setResult(null);
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateId, rawInput }),
    });
    const data = await res.json();
    setLoading(false);
    if (data.error) return alert(data.error);
    setResult(data);
  };

  const approve = async () => {
    if (!result) return;
    await fetch(`/api/generate/${result.id}/approve`, { method: "POST" });
    alert("บันทึกเป็นตัวอย่างสำหรับครั้งถัดไปแล้ว");
  };

  return (
    <main>
      <h1>ระบบสร้างเอกสารราชการอัตโนมัติ</h1>

      <section style={{ marginTop: 32, padding: 16, border: "1px solid #ddd", borderRadius: 8 }}>
        <h2>1. อัปโหลดฟอร์มต้นแบบ (.docx เดิม ไม่ต้องแก้ไฟล์)</h2>
        <p style={{ color: "#666", fontSize: 14 }}>
          แค่ตั้งชื่อและแนบไฟล์ .docx เดิม — ระบบจะวิเคราะห์และจดจำจุดที่เป็นข้อมูลผันแปรให้อัตโนมัติ (ใช้เวลาสักครู่)
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <input placeholder="ชื่อฟอร์ม" value={tplName} onChange={(e) => setTplName(e.target.value)} />
          <input type="file" accept=".docx" onChange={(e) => setTplFile(e.target.files?.[0] || null)} />
          <label style={{ fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
            <input
              type="checkbox"
              checked={pretagged}
              onChange={(e) => setPretagged(e.target.checked)}
            />
            ไฟล์นี้มี {`{tag}`} ใส่มาแล้ว (แม่นยำกว่า ข้ามการวิเคราะห์อัตโนมัติ)
          </label>
          <button onClick={uploadTemplate} disabled={uploading}>
            {uploading ? "กำลังประมวลผล..." : "อัปโหลด"}
          </button>
        </div>
      </section>

      <section style={{ marginTop: 32, padding: 16, border: "1px solid #ddd", borderRadius: 8 }}>
        <h2>2. สร้างเอกสารจากเรื่องใหม่</h2>
        <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} style={{ width: "100%", padding: 8 }}>
          <option value="">-- เลือกฟอร์ม --</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
        <textarea
          placeholder="วางข้อความบันทึกเรื่องใหม่ที่นี่..."
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          rows={8}
          style={{ width: "100%", marginTop: 12, padding: 8 }}
        />
        <button onClick={generate} disabled={loading} style={{ marginTop: 12 }}>
          {loading ? "กำลังประมวลผล..." : "สร้างเอกสาร"}
        </button>
      </section>

      {result && (
        <section style={{ marginTop: 32, padding: 16, border: "1px solid #ddd", borderRadius: 8 }}>
          <h2>3. ผลลัพธ์</h2>
          <pre style={{ background: "#f5f5f5", padding: 12, overflowX: "auto" }}>
            {JSON.stringify(result.extracted, null, 2)}
          </pre>
          <div style={{ display: "flex", gap: 12 }}>
            <a href={`/api/generate/${result.id}/download`}>
              <button>ดาวน์โหลดไฟล์ Word</button>
            </a>
            <button onClick={approve}>ยืนยันถูกต้อง (บันทึกเป็นตัวอย่าง)</button>
          </div>
        </section>
      )}
    </main>
  );
}
