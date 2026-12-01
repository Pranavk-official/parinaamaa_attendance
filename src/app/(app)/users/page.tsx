import type { Metadata } from "next";
import { mustUser, requirePermission } from "@/lib/auth/auth-user";
import { prisma } from "@/lib/db/prisma";
import { fiscalYear, toDateOnly } from "@/lib/domain/fiscal";
import { getFiscalStart, getHolidays } from "@/lib/domain/settings";
import { dayMarks, type DayMarks } from "@/lib/domain/day-marks";
import { PageHeader } from "@/features/shell/page-header";
import { UsersPanel } from "@/features/users/users-panel";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage() {
  const user = await mustUser();
  requirePermission(user, "manage:users");
  const fy = fiscalYear(new Date(), await getFiscalStart());
  const today = toDateOnly(new Date());
  // The calendar tab walks this year, as the employee's own dashboard does.
  const yearStart = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));

  const [users, roles, attendance, leaves, holidays] = await Promise.all([
    prisma.user.findMany({
      include: {
        role: { select: { id: true, name: true, permissions: true } },
        leaveBalances: {
          where: { fiscalYear: fy },
          select: { leaveType: true, allocated: true, perMonth: true, used: true },
        },
        salaryHistory: {
          orderBy: { createdAt: "desc" },
          select: { salary: true, basis: true, createdAt: true },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.role.findMany({ orderBy: { name: "asc" } }),
    prisma.attendance.findMany({
      where: { date: { gte: yearStart } },
      select: { userId: true, date: true, type: true, punchIn: true, punchOut: true },
    }),
    prisma.leaveRequest.findMany({
      where: { status: { not: "REJECTED" }, endDate: { gte: yearStart } },
      select: {
        userId: true,
        type: true,
        status: true,
        startDate: true,
        endDate: true,
        isHalfDay: true,
        halfDaySession: true,
      },
    }),
    getHolidays(),
  ]);

  const marks: Record<string, DayMarks> = Object.fromEntries(
    users.map((u) => [
      u.id,
      dayMarks(
        attendance.filter((a) => a.userId === u.id),
        leaves.filter((l) => l.userId === u.id)
      ),
    ])
  );

  // Prisma Decimal does not cross the server/client boundary, so send a number.
  // Dates go over as YYYY-MM-DD strings for the date inputs.
  const userRows = users.map((u) => ({
    ...u,
    salary: u.salary === null ? null : Number(u.salary),
    annualSalary: u.salaryBasis === "ANNUAL",
    joinedDate: u.joinedDate ? u.joinedDate.toISOString().slice(0, 10) : null,
    relievingDate: u.relievingDate ? u.relievingDate.toISOString().slice(0, 10) : null,
    salaryHistory: u.salaryHistory.map((h) => ({
      ...h,
      salary: h.salary === null ? null : Number(h.salary),
    })),
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Users"
        subtitle={`Manage accounts, roles, and leave allocations for ${fy}.`}
      />
      <UsersPanel
        currentUserId={user.id}
        isSuperAdmin={user.isSuperAdmin}
        users={userRows}
        roles={roles}
        fiscalYear={fy}
        marks={marks}
        holidays={holidays}
        today={today.toISOString().slice(0, 10)}
      />
    </div>
  );
}