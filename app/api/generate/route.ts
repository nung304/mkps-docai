import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/lib/prisma";
import { renderDoc } from "@/lib/renderDoc";

const anthropic = new Anthropic(); // อ่าน ANTHROPIC_API_KEY จาก env อัตโนมัติ

// ซ่อม JSON ที่มีตัวอักษรขึ้นบรรทัดใหม่ดิบ ๆ (raw newline/tab) อยู่ข้างในสตริง
// ซึ่งเป็นสาเหตุที่พบบ่อยที่สุดที่ทำให้ JSON.parse ล้มเหลว เมื่อ AI เขียนข้อความยาวหลายบรรทัด
function sanitizeJsonText(text: string): string {
  let result = "";
  let insideString = false;
  let escaped = false;
  for (const ch of text) {
    if (insideString) {
      if (escaped) {
        result += ch;
        escaped = false;
      } else if (ch === "\\") {
        result += ch;
        escaped = true;
      } else if (ch === '"') {
        result += ch;
        insideString = false;
      } else if (ch === "\n") {
        result += "\\n";
      } else if (ch === "\r") {
        // ข้ามไปเลย มักคู่กับ \n อยู่แล้ว
      } else if (ch === "\t") {
        result += "\\t";
      } else {
        result += ch;
      }
    } else {
      if (ch === '"') {
        insideString = true;
      }
      result += ch;
    }
  }
  return result;
}

export async function POST(req: Request) {
  const { templateId, rawInput } = await req.json();

  if (!templateId || !rawInput) {
    return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
  }

  const template = await prisma.docTemplate.findUnique({ where: { id: templateId } });
  if (!template) {
    return NextResponse.json({ error: "ไม่พบฟอร์มต้นแบบนี้" }, { status: 404 });
  }

  // ดึงตัวอย่างที่เคย "ยืนยันถูกต้อง" แล้วของฟอร์มนี้ มาเป็น few-shot (ล่าสุด 10 เรื่อง)
  const examples = await prisma.docGeneration.findMany({
    where: { templateId, approved: true },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const fieldList = template.fields as string[];

  const msg = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 4000,
    system:
      `คุณคือผู้ช่วยงานสารบรรณตำรวจ หน้าที่คือดึงข้อมูลจากข้อความที่ได้รับ ใส่ลงในช่อง (field) ต่อไปนี้: ` +
      JSON.stringify(fieldList) +
      `\nต้องเขียนด้วยสำนวนราชการไทยแบบเดียวกับตัวอย่างที่เคยทำมาก่อนหน้านี้ (ถ้ามี) ทุกครั้ง ` +
      `\nกฎสำคัญเรื่องเครื่องหมายติ๊กถูก: field ที่ชื่อขึ้นต้นด้วย "checkbox_" ค่าต้องเป็นเครื่องหมาย "/" (เมื่อเข้าเงื่อนไขนั้นจริง) หรือช่องว่างหนึ่งตัวอักษร " " (เมื่อไม่เข้าเงื่อนไข) เท่านั้น ห้ามใส่คำว่า "true", "false", "yes", "no" หรือคำอื่นใดเด็ดขาด` +
      `\nตอบกลับเป็น JSON object เท่านั้น ห้ามมีข้อความอื่นนอกเหนือจาก JSON ห้ามใส่ backtick หรือ \`\`\`json ครอบคำตอบ เช่น {"victim_name":"...","location":"...","checkbox_death":"/"}`,
    messages: [
      ...examples.flatMap((e) => [
        { role: "user" as const, content: e.rawInput },
        { role: "assistant" as const, content: JSON.stringify(e.extracted) },
      ]),
      { role: "user" as const, content: rawInput },
    ],
  });

  const textBlock = msg.content.find((b) => b.type === "text");
  const rawText = textBlock && "text" in textBlock ? textBlock.text : "{}";
  let extracted: Record<string, string> = {};
  let parseError: unknown = null;
  for (const candidate of [
    rawText,
    rawText.replace(/```json|```/g, "").trim(),
    sanitizeJsonText(rawText.replace(/```json|```/g, "").trim()),
  ]) {
    try {
      extracted = JSON.parse(candidate);
      parseError = null;
      break;
    } catch (e) {
      parseError = e;
    }
  }
  if (parseError) {
    console.error("JSON parse failed:", parseError, "raw:", rawText);
    return NextResponse.json({ error: "AI ตอบกลับไม่ใช่ JSON ที่ถูกต้อง กรุณาลองใหม่" }, { status: 500 });
  }

  const outputBuffer = renderDoc(Buffer.from(template.fileData), extracted);

  const generation = await prisma.docGeneration.create({
    data: {
      templateId,
      rawInput,
      extracted,
      outputData: outputBuffer,
      approved: false, // ต้องกดยืนยันก่อน ถึงจะถูกใช้เป็นตัวอย่างครั้งถัดไป
    },
  });

  return NextResponse.json({ id: generation.id, extracted });
}
