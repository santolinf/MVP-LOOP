const pad = (n: number): string => String(n).padStart(2, "0");

/** The calendar day shown in the picker, as YYYY-MM-DD. The picker works in the phone's own time zone. */
export const toIsoDay = (date: Date): string => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Midday, so no daylight-saving change can move the picker to a neighbouring day. */
export function fromIsoDay(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, date ?? 1, 12);
}

/** 2027-01-07 -> 07/01/2027 */
export const formatDay = (day: string): string => day.split("-").reverse().join("/");

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** 2027-01-07 -> 7 January 2027 */
export function formatLongDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return `${date ?? ""} ${MONTHS[(month ?? 1) - 1] ?? ""} ${year ?? ""}`;
}
