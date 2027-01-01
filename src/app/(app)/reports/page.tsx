import type { Metadata } from "next";
import { mustUser, requirePermission } from "@/lib/auth/auth-user";
import { collectPayrollRows } from "@/lib/domain/export-payroll";
import { MUSTER_LEGEND } from "@/lib/domain/muster";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Inbox } from "lucide-react";
import { PageHeader } from "@/features/shell/page-header";
import { ReportExport } from "@/features/billing/report-export";

export const metadata: Metadata = { title: "Reports" };

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

/** Blank rather than ₹0 when no salary is on file: the two mean different things. */
function amount(value: number | null) {
  return value === null ? "—" : money.format(value);
}

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const user = await mustUser();
  requirePermission(user, "view:reports");

  const { preset, month, from, to } = await searchParams;
  const { label, rows } = await collectPayrollRows({
    ...(typeof month === "string" ? { month } : {}),
    ...(typeof from === "string" ? { from } : {}),
    ...(typeof to === "string" ? { to } : {}),
  });

  const totals = rows.reduce(
    (acc, r) => ({
      unpaidLeaveDays: acc.unpaidLeaveDays + r.unpaidLeaveDays,
      monthlyGross: acc.monthlyGross + (r.monthlyGross ?? 0),
      unpaidDeduction: acc.unpaidDeduction + (r.unpaidDeduction ?? 0),
      netPayable: acc.netPayable + (r.netPayable ?? 0),
    }),
    { unpaidLeaveDays: 0, monthlyGross: 0, unpaidDeduction: 0, netPayable: 0 }
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Reports"
        subtitle="Month-end payroll, straight from attendance and approved leave."
      />

      <Card>
        <CardHeader>
          <CardTitle>Payroll export</CardTitle>
          <CardDescription>
            Pick a month, or a custom date range, to see it below — then download it as CSV or XLSX.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ReportExport
            preset={typeof preset === "string" ? preset : undefined}
            // The month actually shown, so the picker cannot disagree with the table.
            month={/^\d{4}-\d{2}$/.test(label) ? label : undefined}
            from={typeof from === "string" ? from : undefined}
            to={typeof to === "string" ? to : undefined}
          />
          <div className="mt-4 flex flex-col gap-1 border-t pt-3 text-xs">
            <p className="font-medium">Muster roll marks</p>
            <dl className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
              {MUSTER_LEGEND.map(([code, meaning]) => (
                <div key={code} className="flex gap-1.5">
                  <dt className="font-mono font-medium text-foreground">{code}</dt>
                  <dd>{meaning}</dd>
                </div>
              ))}
            </dl>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{label}</CardTitle>
          <CardDescription>
            {rows.length} employee{rows.length === 1 ? "" : "s"}. Admins are excluded —
            they record no attendance and draw no leave, as are blocked and
            relieved staff. Working days with no punch and no approved leave are deducted as unpaid.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Inbox />
                </EmptyMedia>
                <EmptyTitle>Nothing for this month</EmptyTitle>
                <EmptyDescription>
                  No employee has attendance or approved leave in {label}.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            // Table already wraps itself in a scroll container.
            <Table stacked>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead className="text-right">Present</TableHead>
                  <TableHead className="text-right">Hours</TableHead>
                  <TableHead className="text-right">Offday</TableHead>
                  <TableHead className="text-right">Total leave</TableHead>
                  <TableHead className="text-right">Unpaid / absent</TableHead>
                  <TableHead className="text-right">Gross</TableHead>
                  <TableHead className="text-right">Deduction</TableHead>
                  <TableHead className="text-right">Net payable</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.email}>
                    <TableCell data-label="Employee" className="font-medium whitespace-nowrap">
                      {r.name}
                      <span className="block font-normal text-muted-foreground">
                        {[r.employeeId, r.designation || r.email].filter(Boolean).join(" · ")}
                      </span>
                    </TableCell>
                    <TableCell data-label="Present" className="text-right tabular-nums">{r.presentDays}</TableCell>
                    <TableCell data-label="Hours" className="text-right tabular-nums">{r.totalHours}</TableCell>
                    <TableCell data-label="Offday" className="text-right tabular-nums">{r.offdayWorkDays}</TableCell>
                    <TableCell data-label="Total leave" className="text-right tabular-nums">{r.totalLeaves}</TableCell>
                    <TableCell data-label="Unpaid" className="text-right tabular-nums">
                      {r.unpaidLeaveDays || "—"}
                    </TableCell>
                    <TableCell data-label="Gross" className="text-right tabular-nums whitespace-nowrap">
                      {amount(r.monthlyGross)}
                    </TableCell>
                    <TableCell
                      data-label="Deduction"
                      className={`text-right tabular-nums whitespace-nowrap ${
                        r.unpaidDeduction ? "text-destructive" : ""
                      }`}
                    >
                      {r.unpaidDeduction ? `- ${money.format(r.unpaidDeduction)}` : "—"}
                    </TableCell>
                    <TableCell data-label="Net payable" className="text-right font-medium tabular-nums whitespace-nowrap">
                      {amount(r.netPayable)}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="border-t-2 font-medium">
                  <TableCell>Total</TableCell>
                  <TableCell colSpan={4} />
                  <TableCell data-label="Unpaid" className="text-right tabular-nums">
                    {totals.unpaidLeaveDays || "—"}
                  </TableCell>
                  <TableCell data-label="Gross" className="text-right tabular-nums whitespace-nowrap">
                    {money.format(totals.monthlyGross)}
                  </TableCell>
                  <TableCell data-label="Deduction" className="text-right tabular-nums whitespace-nowrap text-destructive">
                    {totals.unpaidDeduction ? `- ${money.format(totals.unpaidDeduction)}` : "—"}
                  </TableCell>
                  <TableCell data-label="Net payable" className="text-right tabular-nums whitespace-nowrap">
                    {money.format(totals.netPayable)}
                  </TableCell>
                </TableRow>
              </TableBody>
          </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
