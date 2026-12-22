import { Text } from "react-native";
import { MAX_FUTURE_DATE_DAYS, addLondonDays } from "@loop/domain";
import { NOTICE_PERIOD_OPTIONS, type NoticeValue } from "@loop/ui/notice-options";
import { styles } from "../theme";
import { Choices } from "./choices";
import { DateField } from "./date-field";

const YES_NO = [["NO", "No"], ["YES", "Yes"]] as const;
type Period = (typeof NOTICE_PERIOD_OPTIONS)[number][0];

/**
 * The notice period, "have you handed in your notice?" and, only if so, the contractor's own date. Until notice has been
 * handed in the server works the date out from the notice period, so no date is asked for or calculated here. The
 * rules and wording are shared with the website (`@loop/ui/notice-options`).
 */
export function NoticeFields({ value, onChange }: { value: NoticeValue; onChange: (value: NoticeValue) => void }) {
  return (
    <>
      <Choices
        label="Notice period"
        options={NOTICE_PERIOD_OPTIONS}
        selected={value.period ? [value.period as Period] : []}
        onChange={([period]) => onChange({ ...value, period: period ?? "" })}
      />
      <Choices
        label="Have you handed in your notice?"
        options={YES_NO}
        selected={value.given === null ? [] : [value.given ? "YES" : "NO"]}
        onChange={([answer]) => onChange({ ...value, given: answer === undefined ? null : answer === "YES" })}
      />
      {value.given === false ? (
        <Text style={styles.muted}>
          We work out your earliest possible start date from today and your notice period, and keep it up to date each day. You don&apos;t need to change anything.
        </Text>
      ) : null}
      {value.given === true ? (
        <DateField
          label="Earliest possible start date"
          value={value.date || null}
          onChange={(date) => onChange({ ...value, date })}
          minimumDate={new Date()}
          maximumDate={addLondonDays(new Date(), MAX_FUTURE_DATE_DAYS)}
        />
      ) : null}
    </>
  );
}
