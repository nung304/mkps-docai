import { NextResponse } from "next/server";
import JSZip from "jszip";
import { prisma } from "@/lib/prisma";
import { mergeRuns, extractExistingTags } from "@/lib/docxXml";
import { autoTagTemplate } from "@/lib/autoTag";

// GET: รายชื่อฟอร์มต้นแบบทั้งหมด
export async function GET() {
  const templates = await prisma.docTemplate.findMany({
    select: { id: true, name: true, fields: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(templates);
}

// POST: อัปโหลดฟอร์มต้นแบบใหม่
// - ปกติ: ส่งไฟล์ .docx เดิม -> ระบบใช้ Claude วิเคราะห์และใส่ {tag} ให้อัตโนมัติ
// - pretagged=true: ไฟล์มี {tag} ใส่มาเรียบร้อยแล้ว (เตรียมมาเอง/ให้ผู้เชี่ยวชาญเตรียมให้)
//   ระบบจะข้ามขั้นตอนให้ AI เดา ใช้ tag ที่มีอยู่ตรง ๆ -> แม่นยำ 100% ไม่มีการตีความผิด
export async function POST(req: Request) {
  const form = await req.formData();
  const name = form.get("name") as string;
  const file = form.get("file") as File;
  const pretagged = form.get("pretagged") === "true";

  if (!name || !file) {
    return NextResponse.json({ error: "กรุณาใส่ชื่อฟอร์มและแนบไฟล์ .docx" }, { status: 400 });
  }

  const originalBuffer = Buffer.from(await file.arrayBuffer());

  try {
    const zip = await JSZip.loadAsync(originalBuffer);
    const docXmlFile = zip.file("word/document.xml");
    if (!docXmlFile) {
      return NextResponse.json({ error: "ไฟล์นี้ไม่ใช่ .docx ที่ถูกต้อง" }, { status: 400 });
    }

    const rawXml = await docXmlFile.async("string");
    const mergedXml = mergeRuns(rawXml);

    let finalBuffer: Buffer;
    let fields: string[];

    if (pretagged) {
      // ไฟล์มี {tag} มาแล้ว แค่ merge run ให้เนียน ไม่ต้องให้ AI แตะเนื้อหา
      fields = extractExistingTags(mergedXml);
      if (fields.length === 0) {
        return NextResponse.json(
          { error: "ไม่พบ {tag} ในไฟล์นี้เลย กรุณาตรวจสอบไฟล์ หรือปิดตัวเลือก 'ไฟล์นี้มี tag พร้อมแล้ว'" },
          { status: 400 }
        );
      }
      zip.file("word/document.xml", mergedXml);
      finalBuffer = await zip.generateAsync({ type: "nodebuffer" });
    } else {
      const result = await autoTagTemplate(mergedXml);
      zip.file("word/document.xml", result.taggedXml);
      finalBuffer = await zip.generateAsync({ type: "nodebuffer" });
      fields = result.fields;
    }

    const template = await prisma.docTemplate.create({
      data: { name, fileData: finalBuffer, fields },
    });

    return NextResponse.json({ id: template.id, name: template.name, fields });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: "ประมวลผลไฟล์ไม่สำเร็จ กรุณาตรวจสอบว่าเป็นไฟล์ .docx ที่เปิดได้ปกติ" },
      { status: 500 }
    );
  }
}
