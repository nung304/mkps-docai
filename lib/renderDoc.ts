import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";

// รวมข้อมูลที่ AI ดึงมาได้ เข้ากับไฟล์ .docx ต้นแบบที่มี {tag}
export function renderDoc(
  templateBuffer: Buffer,
  data: Record<string, string>
): Buffer {
  const zip = new PizZip(templateBuffer);
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => "-", // ช่องที่ไม่มีข้อมูล ใส่ "-" แทนการพัง
  });
  doc.render(data);
  return doc.getZip().generate({ type: "nodebuffer" });
}
