import { NextResponse } from "next/server";
import { getCurrentUser, hasPermission } from "@/lib/auth/auth-user";
import { collectMuster, musterToXLSX } from "@/lib/domain/export-payroll";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "export:payroll")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const month = new URL(request.url).searchParams.get("month") ?? undefined;
  const { label, blocks } = await collectMuster(month);
  return new Response(await musterToXLSX(label, blocks), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="muster-roll-${label}.xlsx"`,
    },
  });
}
