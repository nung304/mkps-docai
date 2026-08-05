// รวม <w:r> ที่ format เหมือนกันและอยู่ติดกัน ให้เป็น run เดียว
// เพราะ Word (โดยเฉพาะไฟล์ .doc เก่าที่แปลงมา) มักตัดข้อความไทยเป็นหลาย run
// ทำให้การค้นหา/แทนที่ข้อความไม่แม่นยำถ้าไม่ merge ก่อน
export function mergeRuns(xml: string): string {
  // จับคู่ <w:r>...</w:r> แบบไม่ซ้อน (ไม่มี <w:r> ซ้อนภายใน ซึ่งเป็นกรณีปกติของ run ทั่วไป)
  const runPattern = /<w:r>(?:<w:rPr>([\s\S]*?)<\/w:rPr>)?((?:(?!<w:r>|<\/w:r>)[\s\S])*)<\/w:r>/g;

  // แยกเอกสารเป็น token: ส่วนที่เป็น <w:r>...</w:r> กับส่วนอื่น ๆ (เช่น <w:p>, <w:pPr>, <w:tbl> เป็นต้น)
  const tokens: { type: "run" | "other"; text: string; rPr?: string; body?: string }[] = [];
  let lastIndex = 0;
  let m: RegExpExecArray | null;
  runPattern.lastIndex = 0;
  while ((m = runPattern.exec(xml)) !== null) {
    if (m.index > lastIndex) {
      tokens.push({ type: "other", text: xml.slice(lastIndex, m.index) });
    }
    tokens.push({ type: "run", text: m[0], rPr: m[1] || "", body: m[2] || "" });
    lastIndex = runPattern.lastIndex;
  }
  tokens.push({ type: "other", text: xml.slice(lastIndex) });

  // รวม run ที่ติดกันและมี rPr เหมือนกัน โดยต้องมีแค่ <w:t> เป็นเนื้อหา (กรณีง่าย ปลอดภัยสุด)
  const simpleTextRun = /^<w:t(?: xml:space="preserve")?>([^<]*)<\/w:t>$/;

  const merged: typeof tokens = [];
  for (const tok of tokens) {
    if (tok.type !== "run") {
      merged.push(tok);
      continue;
    }
    const bodyMatch = tok.body ? tok.body.match(simpleTextRun) : null;
    const prev = merged[merged.length - 1];
    if (
      bodyMatch &&
      prev &&
      prev.type === "run" &&
      prev.rPr === tok.rPr &&
      prev.body &&
      prev.body.match(simpleTextRun)
    ) {
      const prevText = prev.body.match(simpleTextRun)![1];
      const newText = prevText + bodyMatch[1];
      prev.body = `<w:t xml:space="preserve">${newText}</w:t>`;
      prev.text = `<w:r>${prev.rPr ? `<w:rPr>${prev.rPr}</w:rPr>` : ""}${prev.body}</w:r>`;
    } else {
      merged.push({ ...tok });
    }
  }

  return merged.map((t) => t.text).join("");
}

// ดึงรายการ <w:t> ทั้งหมดตามลำดับ พร้อมตำแหน่ง (index) ในสตริง สำหรับแทนที่ภายหลัง
export interface TextRun {
  index: number;
  text: string;
  start: number;
  end: number;
}

export function extractTextRuns(xml: string): TextRun[] {
  const pattern = /<w:t(?: xml:space="preserve")?>([^<]*)<\/w:t>/g;
  const runs: TextRun[] = [];
  let m: RegExpExecArray | null;
  let idx = 0;
  while ((m = pattern.exec(xml)) !== null) {
    runs.push({ index: idx, text: m[1], start: m.index, end: pattern.lastIndex });
    idx++;
  }
  return runs;
}

// ดึงรายชื่อ {tag} ที่มีอยู่แล้วในข้อความ (ใช้เมื่ออัปโหลดไฟล์ที่ใส่ tag มาเรียบร้อยแล้ว ไม่ต้องให้ AI เดา)
export function extractExistingTags(xml: string): string[] {
  const pattern = /\{([a-zA-Z0-9_]+)\}/g;
  const tags = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(xml)) !== null) {
    tags.add(m[1]);
  }
  return Array.from(tags);
}
export function replaceTextRuns(
  xml: string,
  replacements: Map<number, string>
): string {
  const runs = extractTextRuns(xml);
  let result = "";
  let lastEnd = 0;
  runs.forEach((run) => {
    result += xml.slice(lastEnd, run.start);
    const newText = replacements.has(run.index) ? replacements.get(run.index)! : run.text;
    result += `<w:t xml:space="preserve">${newText}</w:t>`;
    lastEnd = run.end;
  });
  result += xml.slice(lastEnd);
  return result;
}
