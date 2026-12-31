import { useState } from "react";
import { useAdminFunnel, type AdminFunnelParams } from "@loop/api-client";
import { errMsg } from "../lib.js";

type Range = NonNullable<AdminFunnelParams["range"]>;
const RANGES: { value: Range; label: string }[] = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "all", label: "All time" },
];
const NAMES: Record<string, string> = {
  WHATSAPP: "WhatsApp", LINKEDIN: "LinkedIn", EMAIL: "Email", QR: "QR code", APP: "App share", COPY: "Copied link", UNKNOWN: "Untagged",
  MOBILE: "Phone", TABLET: "Tablet", DESKTOP: "Computer",
};
const via = (step: number | null) => (step === null ? "Signed in" : step === 0 ? "First upload link" : `Reminder ${step}`);

interface Row { label: string; total: number; counts: number[] }

function Split({ caption, columns, rows, names = NAMES }: { caption: string; columns: string[]; rows: Row[]; names?: Record<string, string> }) {
  return (
    <table className="data">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Step</th>
          <th scope="col">All</th>
          {columns.map((c) => <th scope="col" key={c}>{names[c] ?? c}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label}>
            <th scope="row">{r.label}</th>
            <td>{r.total}</td>
            {r.counts.map((n, i) => <td key={columns[i]}>{n}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Issue #41: how far invited people get. Counts come from the API. */
export function Funnel() {
  const [range, setRange] = useState<Range>("30");
  const { data, error } = useAdminFunnel({ range });
  const f = data?.data;
  return (
    <>
      <h2>Registration funnel</h2>
      <label>
        People who started in the last
        <select value={range} onChange={(e) => setRange(e.target.value as Range)}>
          {RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </label>
      <p className="muted">Records older than 30 days are kept only as monthly totals, so longer ranges include whole months.</p>
      {error ? <p role="alert" className="error">Could not load the funnel. {errMsg(error)}</p> : null}
      {f ? (
        <>
          <Split caption="By first invitation link opened in the browser" columns={f.sources} rows={f.steps.map((s) => ({ label: s.label, total: s.total, counts: s.bySource }))} />
          <Split caption="By device" names={{ ...NAMES, UNKNOWN: "Unknown" }} columns={f.devices} rows={f.steps.map((s) => ({ label: s.label, total: s.total, counts: s.byDevice }))} />
          <h3>What brought a late CV</h3>
          {f.cvAddedVia.length === 0 ? <p className="muted">No CVs added later yet.</p> : (
            <ul>{f.cvAddedVia.map((v) => <li key={String(v.reminderStep)}>{via(v.reminderStep)}: {v.count}</li>)}</ul>
          )}
        </>
      ) : !error ? <p className="muted">Loading…</p> : null}
    </>
  );
}
