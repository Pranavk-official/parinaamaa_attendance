// Muster roll: the office's hand-kept attendance sheet, one block per calendar
// month, one row per employee, one cell per day. Pure, so scripts/check.ts can
// assert it; export-payroll.ts feeds it from the database.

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
};

export type MusterCell = number | string;

const iso = (d: Date) => d.toISOString().slice(0, 10);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Paid kinds print as codes and stay out of Total Leave, as on the paper sheet.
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

export const MUSTER_TAIL = [
  "Total Leave",
  "Casual Leave",
  "Earned Leave ",
  "Sick Leave",
  "Leave taken this month after deducting casual leave",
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

const codeDays = (cells: MusterCell[], code: string) =>
  cells.reduce<number>((n, c) => n + (c === code ? 1 : c === `0.5 ${code}` ? 0.5 : 0), 0);

/** Rows for one month: the label row, the header, then one row per person. */
export function musterBlock(
  year: number,
  month: number, // 0-11
  people: MusterPerson[],
  offdays: Set<string>,
  today: Date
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
      const offday = day.getUTCDay() === 0 || day.getUTCDay() === 6 || offdays.has(iso(day));
      return musterCell(p, day, offday, today);
    });
    const total = cells.reduce<number>((n, c) => n + (typeof c === "number" ? c : 0), 0);
    // The sheet's "Casual Leave" column holds comp off, "Earned Leave" paid leave.
    const casual = codeDays(cells, "CL");
    const earned = codeDays(cells, "L");
    return [i + 1, p.name, ...cells, total, casual || "", earned || "", "", total];
  });
  const label = `${MONTHS[month]}/${String(year % 100).padStart(2, "0")}`;
  return [["", "", "", "", label], header, ...rows];
}
