import Anthropic from "@anthropic-ai/sdk";
import { extractTextRuns, replaceTextRuns } from "./docxXml";

const anthropic = new Anthropic();

interface TagSpan {
  start: number;
  end: number;
  tag: string;
  prefix?: string; // ข้อความคงที่ (เช่น ป้ายกำกับ) ที่ต้องเก็บไว้ต้น run แรกของช่วงนี้
}

// ให้ Claude อ่านข้อความทุกท่อนของฟอร์ม แล้วระบุ "ช่วง" (span) ของ index ที่รวมกันเป็นข้อมูลผันแปรหนึ่งจุด
// วิธีคิดแบบช่วงนี้จำเป็นมาก เพราะฟอร์มราชการไทยมักตัดข้อความหนึ่งประโยค (เช่น ที่อยู่) เป็นหลาย run
// การเลือกทีละจุดเดี่ยว ๆ จะทำให้เนื้อหาเก่าตกค้างปนกับข้อมูลใหม่
async function decideSpansWithClaude(numbered: string): Promise<TagSpan[]> {
  const msg = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 4000,
    system: `คุณคือผู้เชี่ยวชาญงานสารบรรณราชการไทย ระดับเดียวกับคนที่นั่งไล่แก้ไฟล์ Word ทีละจุดด้วยมือ
คุณจะได้รับรายการข้อความที่ตัดมาจากฟอร์มเอกสารราชการ แต่ละบรรทัดคือ "index: ข้อความ" (ในรูป JSON string)
งานของคุณคือระบุ "ช่วง" (span) ของ index ที่ต่อเนื่องกัน ซึ่งรวมกันเป็น "ข้อมูลผันแปรหนึ่งจุด" ที่ควรถูกแทนที่ด้วย {tag} เมื่อนำฟอร์มไปใช้กับเรื่องใหม่

หลักสำคัญมาก (ต้องทำตามเป๊ะ เพราะพลาดแล้วเอกสารจะพัง):
1. ข้อความในฟอร์มราชการไทยมักตัดหนึ่งประโยค/ที่อยู่ เป็นหลาย run ติดกัน (เช่น "ม" "." "1" "(" "บ้านโคกนิบง" ")" " ต" "." "ไทรทอง" ...) — ให้รวม index ทั้งหมดที่เป็นส่วนของข้อมูลเดียวกัน (เช่น ที่อยู่ทั้งก้อน) เป็น "หนึ่ง span เดียว" (start ถึง end) ห้ามแยกเป็นหลาย span ย่อยเด็ดขาด เพราะจะทำให้ข้อความเก่าตกค้างปนกับข้อมูลใหม่
2. ถ้า run แรกของ span (index = start) มีป้ายกำกับ/label ปนอยู่กับข้อมูลตัวอย่างในข้อความเดียวกัน (เช่น "บริเวณที่เกิดเหตุ  สวนมะพร้าวหลังบ้านเลขที่ ") ให้ใส่ field "prefix" เป็นข้อความป้ายกำกับที่ต้องคงไว้ (ต้องเป็นข้อความย่อยที่ตรงกับต้นข้อความจริงของ run นั้นเป๊ะ เช่น "บริเวณที่เกิดเหตุ  ") ส่วนที่เหลือ (ข้อมูลตัวอย่าง) จะถูกแทนด้วย {tag} ต่อท้าย prefix — ถ้า run แรกเป็นข้อมูลล้วน ๆ ไม่มีป้ายกำกับปน ไม่ต้องใส่ prefix
3. ถ้าแนวคิดเดียวกัน (เช่น สถานที่เกิดเหตุ) ถูกพูดถึงซ้ำหลายจุดในเอกสาร (เช่น "บริเวณที่เกิดเหตุ" กับ "ลักษณะที่เกิดเหตุ" ที่พูดถึงสถานที่เดียวกัน) ให้สร้างเป็นคนละ span แต่ใช้ "tag" ชื่อเดียวกัน เพื่อให้อัปเดตพร้อมกันทั้งสองจุด
4. เครื่องหมายติ๊กถูกในวงเล็บที่มี run แยกต่างหากชัดเจน (เช่น "/" ตัวเดียวที่ format ต่างจากวงเล็บรอบข้าง) ให้ทำเป็น span เดี่ยว (start=end=index นั้น) ตั้งชื่อ tag สื่อความหมาย เช่น checkbox_urgent — แต่ถ้าเครื่องหมายติ๊กถูกไม่มี run แยกต่างหาก (รวมอยู่ใน run เดียวกับวงเล็บ เช่น "(   ) ") ให้ข้ามไปเลย ไม่ต้องแท็ก เพราะแยกไม่ได้อย่างปลอดภัย
5. ห้ามแตะ: หัวกระดาษ/ชื่อหน่วยงาน/รายชื่อหน่วยรับ-ส่ง, เลขข้อ ("1.", "2." ฯลฯ), ป้ายกำกับล้วน ๆ ที่ไม่มีข้อมูลปน (เช่น "ผู้เสียหาย", "ทรัพย์สินเสียหาย "), เครื่องหมายวรรคตอนตกแต่ง, บรรทัด "……" คั่น, ตำแหน่ง/ชื่อผู้บังคับบัญชาที่ลงท้ายเอกสาร (นายตำรวจชั้นผู้ใหญ่ควบคุม, ผู้กำกับการ) เพราะเป็นสายบังคับบัญชาคงที่ไม่เปลี่ยนตามเรื่อง
5.1 หลักการทั่วไปที่ต้องยึดถือกับทุกฟอร์มที่ได้รับ (ไม่ว่าฟอร์มนั้นจะเป็นของหน่วยงานใด): แต่ละฟอร์มที่ส่งเข้ามาวิเคราะห์ เป็น "แบบฟอร์มของหน่วยงานเดียว ที่หน่วยงานนั้นจะใช้ซ้ำไปเรื่อย ๆ กับทุกเรื่องที่รายงาน" ดังนั้นข้อมูลใดก็ตามที่เป็น "อัตลักษณ์ตายตัวของหน่วยงานเจ้าของฟอร์มนั้น" ต้องถือเป็นข้อความคงที่เสมอ ไม่ว่าจะเป็นหน่วยงานไหนหรือฟอร์มแบบใดก็ตาม เช่น ชื่อหน่วยงาน/สถานี/จังหวัดที่เป็นเจ้าของฟอร์ม, รายชื่อหน่วยงานที่ต้องรับสำเนาเป็นประจำ, ผู้ลงนามตามตำแหน่งประจำที่ลงท้ายเอกสาร, ตราสัญลักษณ์/ครุฑ, เลขที่หนังสือรูปแบบเดิม (ถ้าเป็นรูปแบบตายตัวไม่ใช่เลขรันเฉพาะเรื่อง) — ให้แยกแยะจากบริบทของฟอร์มนั้น ๆ เอง โดยดูว่าข้อความนั้นซ้ำ/สอดคล้องกับตัวตนขององค์กรที่ปรากฏหลายจุดในเอกสารเดียวกันหรือไม่ ถ้าใช่ให้ถือเป็นข้อมูลตายตัว ห้ามแท็ก แม้ฟอร์มนั้นจะไม่เคยเห็นมาก่อนก็ตาม
6. ชื่อ tag ใช้ snake_case ภาษาอังกฤษ ไม่มีเว้นวรรค

ตอบกลับเป็น JSON array เท่านั้น ไม่มีข้อความอื่น รูปแบบ:
[{"start": 92, "end": 93, "tag": "report_date", "prefix": "วันที่ "}, {"start": 99, "end": 99, "tag": "checkbox_heinous"}, ...]`,
    messages: [{ role: "user", content: numbered }],
  });

  const block = msg.content.find((b) => b.type === "text");
  const text = block && "text" in block ? block.text : "[]";
  try {
    return JSON.parse(text);
  } catch {
    const cleaned = text.replace(/```json|```/g, "").trim();
    return JSON.parse(cleaned);
  }
}

// pipeline หลัก: รับ document.xml ดิบ (merge แล้ว) -> วิเคราะห์เป็นช่วง -> ใส่ {tag} -> คืน xml ใหม่ + รายชื่อ field
export async function autoTagTemplate(
  mergedXml: string
): Promise<{ taggedXml: string; fields: string[] }> {
  const runs = extractTextRuns(mergedXml);
  const numbered = runs.map((r) => `${r.index}: ${JSON.stringify(r.text)}`).join("\n");

  const spans = await decideSpansWithClaude(numbered);

  const replacements = new Map<number, string>();
  const fieldSet = new Set<string>();

  for (const span of spans) {
    if (typeof span.start !== "number" || typeof span.end !== "number" || !span.tag) continue;
    if (span.start > span.end) continue;

    const startRun = runs[span.start];
    let prefix = "";
    if (span.prefix && startRun && startRun.text.startsWith(span.prefix)) {
      // ตรวจสอบว่า prefix ที่ AI ให้มา ตรงกับข้อความจริงต้น run เป๊ะ ป้องกันข้อมูลเพี้ยน
      prefix = span.prefix;
    }

    replacements.set(span.start, `${prefix}{${span.tag}}`);
    for (let i = span.start + 1; i <= span.end; i++) {
      replacements.set(i, "");
    }
    fieldSet.add(span.tag);
  }

  const taggedXml = replaceTextRuns(mergedXml, replacements);
  return { taggedXml, fields: Array.from(fieldSet) };
}
