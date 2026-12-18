import { requireDeveloperApi } from "@/lib/tenderexec/dal";
import { NextRequest, NextResponse, connection } from "next/server";
import { prisma } from "@/lib/tenderexec/prisma";

export async function GET() {
  await connection(); // never at build time
  try {
    const groups = await prisma.columnGroup.findMany({
      where: { status: "active" },
      orderBy: { label: "asc" },
    });
    return NextResponse.json({ groups });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const denied = await requireDeveloperApi();
  if (denied) return denied;
  try {
    const body = await request.json();
    const { label, separator, fields } = body;

    if (!label || !fields) {
      return NextResponse.json(
        { error: "label and fields are required" },
        { status: 400 },
      );
    }

    if (!Array.isArray(fields) || fields.length < 2) {
      return NextResponse.json(
        { error: "fields must be an array with at least 2 items" },
        { status: 400 },
      );
    }

    const group = await prisma.columnGroup.create({
      data: {
        label,
        separator: separator || " @ ",
        fields: JSON.stringify(fields),
      },
    });

    return NextResponse.json({ group }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 },
    );
  }
}
