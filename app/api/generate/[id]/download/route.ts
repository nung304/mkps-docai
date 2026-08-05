import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const gen = await prisma.docGeneration.findUnique({ where: { id: params.id } });
  if (!gen || !gen.outputData) {
    return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
  }

  return new NextResponse(Buffer.from(gen.outputData), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="document-${params.id}.docx"`,
    },
  });
}
