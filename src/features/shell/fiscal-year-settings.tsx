"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { toast } from "sonner";
import { Save, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { fiscalYear, fiscalYearRange, type FiscalStart } from "@/lib/domain/fiscal";
import { updateFiscalStartAction } from "@/lib/server/actions/settings";

// UTC midnight to local midnight, so the picker and label show the same day anywhere.
const localDay = (d: Date) => new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

function DayField({ label, value, onPick }: { label: string; value: Date; onPick: (d: Date) => void }) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Popover>
        <PopoverTrigger
          render={
            <Button
              variant="outline"
              className="w-full justify-start font-normal"
              aria-label={`${label} ${format(value, "d MMMM")}`}
            >
              <CalendarDays />
              {format(value, "d MMM")}
            </Button>
          }
        />
        <PopoverContent align="start" className="w-auto p-0" sideOffset={4}>
          <Calendar
            mode="single"
            selected={value}
            defaultMonth={value}
            onSelect={(d) => d && onPick(d)}
            autoFocus
          />
        </PopoverContent>
      </Popover>
    </Field>
  );
}

// Pick any date — only its month and day are remembered. The year repeats.
export function FiscalYearSettings({ start }: { start: FiscalStart }) {
  const router = useRouter();
  const [draft, setDraft] = useState(start);
  const [busy, startTransition] = useTransition();
  const unchanged = draft.month === start.month && draft.day === start.day;

  const save = () => {
    startTransition(async () => {
      const res = await updateFiscalStartAction(draft);
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Financial year updated");
      router.refresh();
    });
  };

  const fy = fiscalYear(new Date(), draft);
  const range = fiscalYearRange(fy, draft);
  const startsOn = localDay(range.start);
  const endsOn = localDay(range.end);
  const setStart = (d: Date) => setDraft({ month: d.getMonth(), day: d.getDate() });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Financial year</CardTitle>
        <CardDescription>
          Pick the start or the end — the other follows, so the year is always 12
          months. Only the month and day are remembered, and it repeats every year.
          Leave balances and statutory accruals reset on the start date.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <DayField label="Starts on" value={startsOn} onPick={setStart} />
        {/* Only the start is stored: picking an end moves the start to the day after. */}
        <DayField
          label="Ends on"
          value={endsOn}
          onPick={(d) => setStart(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1))}
        />
        <Button onClick={save} disabled={busy || unchanged}>
          {busy ? <Spinner /> : <Save />}
          Save
        </Button>
      </CardContent>
      <CardContent>
        <FieldDescription>
          FY {fy} runs {format(startsOn, "d MMM yyyy")} to {format(endsOn, "d MMM yyyy")}.
        </FieldDescription>
      </CardContent>
    </Card>
  );
}