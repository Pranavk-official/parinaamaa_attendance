"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { differenceInCalendarDays, format } from "date-fns";
import { toast } from "sonner";
import { CalendarHeart, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { deleteHolidayAction, saveHolidayAction } from "@/lib/server/actions/settings";
import type { DayMarks, MarkKind } from "@/lib/domain/day-marks";

/** `date` is "YYYY-MM-DD", the IST calendar day. */
export type Holiday = { id: string; date: string; name: string };

// Local midnight, so the day-picker cell and the stored day always agree.
const toDay = (iso: string) => new Date(`${iso}T00:00:00`);
const toIso = (d: Date) => format(d, "yyyy-MM-dd");

// Red, as on a printed calendar, plus weight and underline so a holiday never
// reads by colour alone. Read-only calendars render plain cells, pickers render
// buttons; style both.
const holidayCell =
  "font-semibold text-destructive underline underline-offset-4 [&_button]:font-semibold [&_button]:text-destructive [&_button]:underline [&_button]:underline-offset-4";

function fromToday(today: string, date: string) {
  const n = differenceInCalendarDays(toDay(date), toDay(today));
  return n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
}

function HolidayList({
  holidays,
  today,
  onPick,
  onDelete,
  busyId,
}: {
  holidays: Holiday[];
  today?: string;
  onPick: (h: Holiday) => void;
  onDelete?: (h: Holiday) => void;
  busyId?: string | null;
}) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {holidays.map((h) => (
        <li key={h.id} className="flex items-center gap-2 py-1.5">
          <Button
            variant="ghost"
            className="h-auto min-h-11 min-w-0 flex-1 justify-start gap-3 px-2 text-left font-normal whitespace-normal"
            onClick={() => onPick(h)}
          >
            <Badge
              variant="outline"
              className="w-16 shrink-0 justify-center border-destructive/40 text-destructive tabular-nums"
            >
              {format(toDay(h.date), "d MMM")}
            </Badge>
            <span className="flex min-w-0 flex-col">
              <span className="break-words">{h.name}</span>
              <span className="text-xs text-muted-foreground">
                {format(toDay(h.date), "EEEE")}
                {today && h.date >= today && ` · ${fromToday(today, h.date)}`}
              </span>
            </span>
          </Button>
          {onDelete && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Remove ${h.name}`}
              disabled={busyId === h.id}
              onClick={() => onDelete(h)}
            >
              {busyId === h.id ? <Spinner /> : <Trash2 />}
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

function NoHolidays({ hint }: { hint: string }) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CalendarHeart />
        </EmptyMedia>
        <EmptyTitle>No holidays</EmptyTitle>
        <EmptyDescription>{hint}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

// Dot under the day number. Classes are spelled out in full so Tailwind sees them.
const DOT =
  "[&_button]:after:absolute [&_button]:after:bottom-1 [&_button]:after:left-1/2 [&_button]:after:size-1.5 [&_button]:after:-translate-x-1/2 [&_button]:after:rounded-full";
const KINDS: Record<MarkKind, { label: string; cell: string; swatch: string }> = {
  WFO: { label: "Office", cell: "[&_button]:after:bg-chart-1", swatch: "bg-chart-1" },
  WFH: { label: "Home", cell: "[&_button]:after:bg-chart-2", swatch: "bg-chart-2" },
  OFFDAY_WORK: { label: "Off-day work", cell: "[&_button]:after:bg-chart-4", swatch: "bg-chart-4" },
  LEAVE: { label: "Leave", cell: "[&_button]:after:bg-chart-3", swatch: "bg-chart-3" },
  LEAVE_PENDING: {
    label: "Pending leave",
    cell: "[&_button]:after:border [&_button]:after:border-chart-3",
    swatch: "border border-chart-3",
  },
};

function Swatch({ kind }: { kind: MarkKind }) {
  return <span aria-hidden className={`size-2 shrink-0 rounded-full ${KINDS[kind].swatch}`} />;
}

/**
 * Month calendar: holidays in red, plus optional per-day marks (attendance,
 * leave) as dots. Tapping a day spells out what the dots mean, so nothing is
 * conveyed by colour alone.
 */
export function DayCalendar({
  holidays,
  today,
  marks,
  title = "Holiday calendar",
  description = "Office closed. Working these days earns compensatory leave.",
}: {
  holidays: Holiday[];
  today: string;
  marks?: DayMarks;
  title?: string;
  description?: string;
}) {
  const [month, setMonth] = useState(() => toDay(today));
  const [selected, setSelected] = useState(() => toDay(today));
  const upcoming = holidays.filter((h) => h.date >= today).slice(0, marks ? 3 : 6);

  const kinds = Object.keys(KINDS) as MarkKind[];
  const byKind = Object.fromEntries(kinds.map((k) => [k, [] as Date[]])) as Record<MarkKind, Date[]>;
  // ponytail: one dot per day, the last mark wins; the day detail lists them all.
  for (const [day, list] of Object.entries(marks ?? {})) byKind[list.at(-1)!.kind].push(toDay(day));
  // Only kinds this person actually has: an all-zero "Office" row on a leave
  // calendar is noise.
  const legend = kinds.filter((k) => Object.values(marks ?? {}).some((l) => l.some((m) => m.kind === k)));
  const monthKey = format(month, "yyyy-MM");
  const monthCount = (k: MarkKind) =>
    Object.entries(marks ?? {}).filter(([d, l]) => d.startsWith(monthKey) && l.some((m) => m.kind === k)).length;

  const day = toIso(selected);
  const dayHoliday = holidays.find((h) => h.date === day);
  const dayMarks = marks?.[day] ?? [];
  const weekend = selected.getDay() === 0 || selected.getDay() === 6;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      {/* Container query: the card sits in a half-width column on wide screens. */}
      <CardContent className="@container">
        <div className="grid gap-6 @lg:grid-cols-[auto_1fr]">
          <div className="flex flex-col gap-3">
            <Calendar
              mode="single"
              required
              selected={selected}
              onSelect={setSelected}
              month={month}
              onMonthChange={setMonth}
              today={toDay(today)}
              modifiers={{ holiday: holidays.map((h) => toDay(h.date)), ...byKind }}
              modifiersClassNames={{
                holiday: holidayCell,
                ...Object.fromEntries(kinds.map((k) => [k, `${DOT} ${KINDS[k].cell}`])),
              }}
              className="mx-auto [--cell-size:--spacing(10)]"
            />
            {legend.length > 0 && (
              <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {legend.map((k) => (
                  <li key={k} className="flex items-center gap-1.5">
                    <Swatch kind={k} />
                    {KINDS[k].label}
                    <span className="font-medium text-foreground tabular-nums">{monthCount(k)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <section aria-live="polite" className="flex flex-col gap-2 bg-muted/50 p-3">
              <p className="text-sm font-medium">
                {format(selected, "EEEE, d MMM")}
                {day === today && <span className="font-normal text-muted-foreground"> · today</span>}
              </p>
              <ul className="flex flex-col gap-1.5 text-sm">
                {dayHoliday && <li className="font-medium text-destructive">Holiday · {dayHoliday.name}</li>}
                {dayMarks.map((m, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <Swatch kind={m.kind} />
                    {m.text}
                  </li>
                ))}
                {!dayHoliday && dayMarks.length === 0 && (
                  <li className="text-muted-foreground">{weekend ? "Weekend" : "Nothing recorded"}</li>
                )}
              </ul>
            </section>
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">Upcoming holidays</p>
              {upcoming.length === 0 ? (
                <NoHolidays hint="Nothing scheduled ahead." />
              ) : (
                <HolidayList
                  holidays={upcoming}
                  today={today}
                  onPick={(h) => {
                    setMonth(toDay(h.date));
                    setSelected(toDay(h.date));
                  }}
                />
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/** Admin editor: pick a day, name it, save. Picking an existing holiday renames it. */
export function HolidaySettings({ holidays, today }: { holidays: Holiday[]; today: string }) {
  const router = useRouter();
  const [date, setDate] = useState<Date | undefined>();
  const [month, setMonth] = useState(() => toDay(today));
  const [name, setName] = useState("");
  const [busy, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);

  // Past years stay marked on the calendar; the list keeps to this year on.
  const listed = holidays.filter((h) => h.date >= today.slice(0, 4));
  const existing = date && holidays.find((h) => h.date === toIso(date));

  const pick = (d: Date | undefined) => {
    setDate(d);
    setName((d && holidays.find((h) => h.date === toIso(d))?.name) ?? "");
  };

  const save = () => {
    if (!date) return;
    startTransition(async () => {
      const res = await saveHolidayAction({ date: toIso(date), name });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(existing ? "Holiday renamed" : "Holiday added");
      pick(undefined);
      router.refresh();
    });
  };

  const remove = (h: Holiday) => {
    setBusyId(h.id);
    startTransition(async () => {
      await deleteHolidayAction(h.id);
      setBusyId(null);
      toast.success(`${h.name} removed`);
      if (date && toIso(date) === h.date) pick(undefined);
      router.refresh();
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Holidays</CardTitle>
        <CardDescription>
          Company holidays. A punch-in on one is recorded as off-day work and earns
          compensatory leave, same as a weekend.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 md:grid-cols-[auto_1fr]">
        <div className="flex flex-col gap-4">
          <Calendar
            mode="single"
            selected={date}
            onSelect={pick}
            month={month}
            onMonthChange={setMonth}
            modifiers={{ holiday: holidays.map((h) => toDay(h.date)) }}
            modifiersClassNames={{ holiday: holidayCell }}
            className="mx-auto [--cell-size:--spacing(9)]"
          />
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <Field>
              <FieldLabel htmlFor="holiday-name">
                {date ? format(date, "EEEE, d MMMM yyyy") : "Pick a date above"}
              </FieldLabel>
              <Input
                id="holiday-name"
                placeholder="e.g. Diwali"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!date}
                maxLength={80}
              />
              {existing && <FieldDescription>Already a holiday — saving renames it.</FieldDescription>}
            </Field>
            <Button type="submit" disabled={busy || !date || !name.trim()}>
              {busy && !busyId ? <Spinner /> : <Plus />}
              {existing ? "Rename holiday" : "Add holiday"}
            </Button>
          </form>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <p className="text-sm font-medium">{listed.length} scheduled</p>
          {listed.length === 0 ? (
            <NoHolidays hint="Pick a date on the calendar to add one." />
          ) : (
            <HolidayList
              holidays={listed}
              today={today}
              onPick={(h) => {
                setMonth(toDay(h.date));
                pick(toDay(h.date));
              }}
              onDelete={remove}
              busyId={busyId}
            />
          )}
        </div>
      </CardContent>
    </Card>
  );
}
