// Muster roll: the office's hand-kept attendance sheet, one block per calendar
// month, one row per employee, one cell per day. Pure, so scripts/check.ts can
// assert it; export-payroll.ts feeds it from the database.

import { countDays, remainingDays, type FiscalStart } from "./fiscal";

export type MusterLeave = {
  type: "REGULAR" | "PAID" | "COMPENSATORY";
  startDate: Date;
  endDate: Date;
  isHalfDay: boolean;
};

export type MusterPerson = {
  name: string;
  joinedDate: Date | null;
  relievingDate: Date | null;
  /** IST days ("YYYY-MM-DD") with a punch-in, and where it was worked. */
  attended: Map<string, "WFO" | "WFH" | "OFFDAY_WORK">;
  /** Approved leave only. */
  leaves: MusterLeave[];
  /** This fiscal year's paid allocation; null when none was ever set. */
  paid: { allocated: number; perMonth: number } | null;
};

export type MusterCell = number | string;

const iso = (d: Date) => d.toISOString().slice(0, 10);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Leave drawn from a balance prints as a code; unpaid days print as numbers.
const CODES = { PAID: "L", COMPENSATORY: "CL" } as const;

/** What each mark means; the Reports page prints this next to the export. */
export const MUSTER_LEGEND: [code: string, meaning: string][] = [
  ["0", "Present at the office"],
  ["WH", "Worked from home"],
  ["L", "Paid leave"],
  ["CL", "Comp off"],
  ["1 / 0.5", "Absent or unpaid leave, full or half day"],
  ["_", "Not employed yet, or relieved"],
  ["blank", "Weekend, holiday, or a day not over yet"],
];

// Total is paid + unpaid. Comp off was earned by working an off-day, so it
// stays out of the total, as on the paper sheet.
export const MUSTER_TAIL = [
  "Paid Leave (L)",
  "Unpaid / Absent",
  "Total Leave (Paid + Unpaid)",
  "Comp Off (CL)",
  "Paid Leave Balance (Left / FY Total)",
];

/**
 * One day: 0 present at the office, WH worked from home, 1 / 0.5 unpaid leave
 * or absence, L paid leave, CL comp off, "_" a working day outside
 * employment, "" an off-day or a day not yet over. `day` is a UTC-midnight
 * date, as Prisma returns @db.Date.
 */
export function musterCell(p: MusterPerson, day: Date, offday: boolean, today: Date): MusterCell {
  if ((p.joinedDate && day < p.joinedDate) || (p.relievingDate && day > p.relievingDate)) {
    return offday ? "" : "_";
  }
  const worked = p.attended.get(iso(day));
  const attended = worked !== undefined;
  // Off-day work is a plain present; an untouched weekend is not a leave day.
  if (offday && !attended) return "";
  const leave = p.leaves.find((l) => l.startDate <= day && day <= l.endDate);
  if (leave) {
    const code = leave.type === "REGULAR" ? null : CODES[leave.type];
    if (code) return leave.isHalfDay ? `0.5 ${code}` : code;
    return leave.isHalfDay ? 0.5 : 1;
  }
  if (attended) return worked === "WFH" ? "WH" : 0;
  // Today may still get its punch; future days have nothing to say.
  return day >= today ? "" : 1;
}

const isOffday = (day: Date, holidays: Set<string>) =>
  day.getUTCDay() === 0 || day.getUTCDay() === 6 || holidays.has(iso(day));

const unpaidIn = (cells: MusterCell[]) =>
  cells.reduce<number>((n, c) => n + (typeof c === "number" ? c : 0), 0);

const codeDays = (cells: MusterCell[], code: string) =>
  cells.reduce<number>((n, c) => n + (c === code ? 1 : c === `0.5 ${code}` ? 0.5 : 0), 0);

/**
 * Leave in [from, endExclusive), counted off the same marks as the muster so
 * payroll cannot disagree with it. Total is paid + unpaid; unpaid is what gets
 * deducted, and includes absence.
 */
export function periodLeave(
  p: MusterPerson,
  from: Date,
  endExclusive: Date,
  holidays: Set<string>,
  today: Date
): { total: number; unpaid: number } {
  const cells: MusterCell[] = [];
  for (let t = from.getTime(); t < endExclusive.getTime(); t += 86_400_000) {
    const day = new Date(t);
    cells.push(musterCell(p, day, isOffday(day, holidays), today));
  }
  const unpaid = unpaidIn(cells);
  return { total: codeDays(cells, "L") + unpaid, unpaid };
}

/**
 * Paid leave as "left / total for the fiscal year" at the close of a month. The
 * total is the whole year's entitlement (from joining, until relieving). Taken
 * days are charged as approval charges them: by calendar day, to the year the
 * leave starts in.
 */
export function paidBalanceAt(
  p: MusterPerson,
  monthEnd: Date,
  fy: { start: Date; end: Date },
  fyStart: FiscalStart
): MusterCell {
  if (!p.paid) return "";
  const until = p.relievingDate && p.relievingDate < fy.end ? p.relievingDate : fy.end;
  const total = remainingDays({ ...p.paid, used: 0 }, fyStart, p.joinedDate, until);
  const used = p.leaves
    .filter((l) => l.type === "PAID" && l.startDate >= fy.start && l.startDate <= monthEnd)
    .reduce((n, l) => n + countDays(l.startDate, l.endDate < monthEnd ? l.endDate : monthEnd, l.isHalfDay), 0);
  return `${total - used} / ${total}`;
}

/** Rows for one month: the label row, the header, then one row per person. */
export function musterBlock(
  year: number,
  month: number, // 0-11
  people: MusterPerson[],
  offdays: Set<string>,
  today: Date,
  fy: { start: Date; end: Date },
  fyStart: FiscalStart
): MusterCell[][] {
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const header = [
    "NO",
    "NAME of the STEWARD",
    ...Array.from({ length: 31 }, (_, i) => (i < days ? i + 1 : "")),
    ...MUSTER_TAIL,
  ];
  const rows = people.map((p, i) => {
    const cells = Array.from({ length: 31 }, (_, d): MusterCell => {
      if (d >= days) return "";
      const day = new Date(Date.UTC(year, month, d + 1));
      return musterCell(p, day, isOffday(day, offdays), today);
    });
    const unpaid = unpaidIn(cells);
    const paid = codeDays(cells, "L");
    const balance = paidBalanceAt(p, new Date(Date.UTC(year, month, days)), fy, fyStart);
    return [i + 1, p.name, ...cells, paid, unpaid, paid + unpaid, codeDays(cells, "CL"), balance];
  });
  const label = `${MONTHS[month]}/${String(year % 100).padStart(2, "0")}`;
  return [["", "", "", "", label], header, ...rows];
}
