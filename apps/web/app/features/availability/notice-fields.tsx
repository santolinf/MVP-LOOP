import type { JoinProfileDto } from "@loop/api-client";
import { londonDate } from "@loop/domain";
import { NOTICE_PERIOD_OPTIONS, noticePatch, noticeProblem, savedNotice, type NoticeValue } from "@loop/ui/notice-options";
import { useState } from "react";
import { INPUT, OptionGroup, Radio, TextField } from "../join/form-bits";
import { Muted } from "../marketing/primitives";

type Profile = Pick<JoinProfileDto, "noticePeriod" | "noticeGiven" | "earliestStartDate"> | null;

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
    // The rules are shared with the app; only the period's type is narrowed here, to the values the server accepts.
    patch: (permanent: boolean) => noticePatch(permanent, value) as Pick<JoinProfileDto, "noticeGiven" | "earliestStartDate"> & { noticePeriod: JoinProfileDto["noticePeriod"]; noticePeriodText?: null },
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
