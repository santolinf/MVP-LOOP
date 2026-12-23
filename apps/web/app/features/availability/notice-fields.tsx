import type { JoinProfileDto } from "@loop/api-client";
import { londonDate } from "@loop/domain";
import { NOTICE_PERIOD_OPTIONS } from "@loop/ui/notice-options";
import { useState } from "react";
import { INPUT, OptionGroup, Radio, TextField } from "../join/form-bits";
import { Muted } from "../marketing/primitives";

/** A permanent employee's answers. `period` and `date` are empty strings until chosen; `given` is null until answered. */
export interface NoticeValue {
  period: string;
  given: boolean | null;
  date: string;
}

type Profile = Pick<JoinProfileDto, "noticePeriod" | "noticeGiven" | "earliestStartDate"> | null;

type Saved = { noticeGiven?: boolean | null; noticePeriod?: string | null; earliestStartDate?: string | null } | null;

/** What a form starts from: what is saved. While the date is calculated it is not the contractor's to carry over; a saved but unconfirmed one is. */
export function savedNotice(profile: Saved): NoticeValue {
  const given = profile?.noticeGiven ?? null;
  return { period: profile?.noticePeriod ?? "", given, date: given === false ? "" : (profile?.earliestStartDate ?? "") };
}

/** What is still needed before a permanent employee can save, or null. The server applies the same date rule. */
export function noticeProblem(value: NoticeValue, profile: Saved, today: string): string | null {
  if (!value.period) return "Choose your notice period.";
  if (value.given === null) return "Tell us whether you have handed in your notice.";
  if (value.given && !value.date) return "Enter your earliest possible start date.";
  // A date saved earlier is accepted unchanged, so that saving something else never fails because it has since passed.
  if (value.given && value.date !== (profile?.earliestStartDate ?? "") && value.date < today) {
    return "Your earliest possible start date cannot be in the past.";
  }
  return null;
}

/**
 * The fields to send back with the rest of the saved profile. The older free text is left alone: the server writes it
 * from the notice period, and changing it from here would make this look like an older app's save.
 */
export function noticePatch(permanent: boolean, value: NoticeValue): Pick<JoinProfileDto, "noticePeriod" | "noticeGiven" | "earliestStartDate"> & { noticePeriodText?: null } {
  if (!permanent) return { noticePeriod: null, noticeGiven: null, earliestStartDate: null, noticePeriodText: null };
  return {
    noticePeriod: value.period as JoinProfileDto["noticePeriod"],
    noticeGiven: value.given,
    // Handed in: the contractor's own date. Not handed in: none is sent, because the server works it out.
    earliestStartDate: value.given ? value.date : null,
  };
}

/**
 * One place for the notice period, "have you handed in notice?" and fixed start date, used by the join step and by My
 * LOOP. A date is only asked for once notice has been handed in; until then the server works it out from the notice
 * period, so it is never typed or calculated here. Anything not yet touched shows what is saved.
 */
export function useNotice(profile: Profile) {
  const [edit, setEdit] = useState<Partial<NoticeValue>>({});
  const value: NoticeValue = { ...savedNotice(profile), ...edit };
  const set = (patch: Partial<NoticeValue>) => setEdit((e) => ({ ...e, ...patch }));
  return {
    value,
    set,
    problem: () => noticeProblem(value, profile, londonDate(new Date())),
    patch: (permanent: boolean) => noticePatch(permanent, value),
  };
}

export function NoticeFields({ notice }: { notice: ReturnType<typeof useNotice> }) {
  const { value, set } = notice;
  return (
    <>
      <label className="block">
        <span className="mb-1 block font-semibold">Notice period *</span>
        <select className={INPUT} value={value.period} onChange={(e) => set({ period: e.target.value })}>
          <option value="">Choose…</option>
          {NOTICE_PERIOD_OPTIONS.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <OptionGroup legend="Have you handed in your notice?" required>
        <Radio name="notice-given" label="No" checked={value.given === false} onChange={() => set({ given: false })} />
        <Radio name="notice-given" label="Yes" checked={value.given === true} onChange={() => set({ given: true })} />
      </OptionGroup>
      {value.given === false && (
        <Muted className="text-sm">
          We work out your earliest possible start date from today and your notice period, and keep it up to date each day. You don't need to change anything.
        </Muted>
      )}
      {value.given === true && (
        <TextField
          label="Earliest possible start date"
          type="date"
          required
          value={value.date}
          onChange={(date) => set({ date })}
          hint="This is the date you have agreed, so it stays as you enter it."
        />
      )}
    </>
  );
}
