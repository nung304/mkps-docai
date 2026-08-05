import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// ผู้ใช้กดยืนยันว่าเอกสารนี้ถูกต้อง -> เก็บไว้เป็นตัวอย่าง (แพทเทิร์น) ให้ AI ใช้ครั้งถัดไป
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const gen = await prisma.docGeneration.update({
    where: { id: params.id },
    data: { approved: true },
  });
  return NextResponse.json({ ok: true, id: gen.id });
}
