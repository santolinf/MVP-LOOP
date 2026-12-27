import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAdminCvFollowUps, useAdminResolveCallTask, type AdminCvFollowUpsStage, type AdminCvFollowUpListDtoItemsItem } from "@loop/api-client";
import { DataTable, Notice, Pager, columnsFor, fmt, fullName } from "../lib.js";

const col = columnsFor<AdminCvFollowUpListDtoItemsItem>();
const STAGES: { value: AdminCvFollowUpsStage; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "WAITING", label: "No CV yet" },
  { value: "CALL", label: "Needs a call" },
  { value: "UPLOADED", label: "CV in, not live" },
  { value: "LIVE", label: "Live" },
  { value: "FLAGGED", label: "CV we could not read" },
];

function cvText(r: AdminCvFollowUpListDtoItemsItem): string {
  if (r.cvProblem === "UNREADABLE") return "No text in the file: ask for another";
  if (r.cvProblem === "AI_FAILED") return "Saved, not read automatically";
  if (r.cvState === "PROCESSING") return "Being read";
  return r.cvState === "ACCEPTED" ? `Added ${fmt(r.uploadedAt)}` : "Not added";
}

/** Issue #41: contractors who left their CV for later, and CVs that could not be read. */
export function CvFollowUp({ can }: { can: (p: string) => boolean }) {
  const qc = useQueryClient();
  const [stage, setStage] = useState<AdminCvFollowUpsStage>("ALL");
  const [page, setPage] = useState(1);
  const { data, error } = useAdminCvFollowUps({ stage, page, pageSize: 25 });
  const resolve = useAdminResolveCallTask({ mutation: { onSuccess: () => qc.invalidateQueries() } });
  const list = data?.data;

  const columns = col.columns([
    col.display({ id: "name", header: "Contractor", cell: ({ row }) => fullName(row.original) }),
    col.display({ id: "contact", header: "Contact", cell: ({ row }) => <>{row.original.phone ?? "—"}<br />{row.original.email ?? "—"}</> }),
    col.accessor("deferredAt", { header: "Chose “Do it later”", cell: (c) => fmt(c.getValue()) }),
    col.display({ id: "cv", header: "CV", cell: ({ row }) => cvText(row.original) }),
    col.display({ id: "reminders", header: "Reminders", cell: ({ row }) => `${row.original.remindersSent} of 8 sent${row.original.remindersStopped ? " (stopped by them)" : ""}` }),
    col.display({ id: "live", header: "Live", cell: ({ row }) => (row.original.live ? "Yes" : "No") }),
    col.display({
      id: "task",
      header: "Call task",
      cell: ({ row }) => {
        const t = row.original.callTask;
        if (!t) return "—";
        return can("availability.manage_tasks") ? (
          <span className="row">
            <button type="button" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: t.id, data: { outcome: "DONE" } })}>Mark called</button>
            <button type="button" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: t.id, data: { outcome: "CANCELLED" } })}>Cancel</button>
          </span>
        ) : (
          "Call due"
        );
      },
    }),
  ]);

  return (
    <>
      <h2>CV follow-up</h2>
      <label>
        Show
        <select value={stage} onChange={(e) => { setPage(1); setStage(e.target.value as AdminCvFollowUpsStage); }}>
          {STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </label>
      <Notice error={error ?? resolve.error} />
      <DataTable data={list?.items ?? []} columns={columns} empty="Nobody to follow up." />
      {list ? <Pager page={list.page} pageSize={list.pageSize} total={list.total} onPage={setPage} /> : null}
    </>
  );
}
