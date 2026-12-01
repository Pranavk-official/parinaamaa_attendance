"use client";

import { useState } from "react";
import { CalendarX } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { DayCalendar, type Holiday } from "@/features/shell/holiday-calendar";
import type { DayMarks } from "@/lib/domain/day-marks";

/** Any employee's calendar, the same one they see on their own dashboard. */
export function UserCalendar({
  people,
  marks,
  holidays,
  today,
}: {
  people: { id: string; name: string }[];
  marks: Record<string, DayMarks>;
  holidays: Holiday[];
  today: string;
}) {
  const [userId, setUserId] = useState(people[0]?.id ?? "");

  if (people.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CalendarX />
          </EmptyMedia>
          <EmptyTitle>No employees</EmptyTitle>
          <EmptyDescription>Admins record no attendance, so there is no calendar to show.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const name = people.find((p) => p.id === userId)?.name ?? "";
  return (
    <div className="flex flex-col gap-4">
      <Select
        value={userId}
        onValueChange={(v) => v && setUserId(v)}
        items={people.map((p) => ({ value: p.id, label: p.name }))}
      >
        <SelectTrigger className="w-full sm:w-64" aria-label="Employee">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {people.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {/* Keyed so switching people resets the month and selected day. */}
      <DayCalendar
        key={userId}
        title={name}
        description="Attendance, leave and holidays. Tap a day for details."
        holidays={holidays}
        today={today}
        marks={marks[userId] ?? {}}
      />
    </div>
  );
}
