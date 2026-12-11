import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  getListLoopMessagesQueryKey,
  getListNotificationsQueryKey,
  useListLoopMessages,
  useListNotifications,
  useMarkLoopMessageRead,
  useMarkNotificationRead,
} from "@loop/api-client";
import { isReturnTargetId, routeForReturnTarget } from "@loop/domain";
import { Muted } from "../marketing/primitives";
import { MeGate, PANEL } from "./frame";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Europe/London" });

interface Entry {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  target?: string | null;
}

/** One message or notification: closed until chosen, and marked read the first time it is opened. */
function Item({ entry, onRead }: { entry: Entry; onRead: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="border-t border-[#20485b] py-2 first:border-t-0">
      <button
        type="button"
        aria-expanded={open}
        className="flex w-full items-baseline justify-between gap-3 text-left text-xs"
        onClick={() => {
          setOpen((o) => !o);
          if (!entry.read) onRead();
        }}
      >
        <span className={entry.read ? "text-[#c5d4dc]" : "font-bold text-[#f0f6fa]"}>
          {!entry.read && <span className="mr-2 text-[9px] font-extrabold uppercase tracking-wider text-lime">New</span>}
          {entry.title}
        </span>
        <span className="shrink-0 text-[#89a4b5]">{day(entry.createdAt)}</span>
      </button>
      {open && (
        <div className="mt-2 text-xs text-[#a0b8c6]">
          <p className="whitespace-pre-line">{entry.body}</p>
          {/* The target is an allow-listed id, never a URL. */}
          {isReturnTargetId(entry.target) && (
            <Link to={routeForReturnTarget(entry.target)} className="mt-1 inline-block text-lime underline">
              Open
            </Link>
          )}
        </div>
      )}
    </li>
  );
}

function Panel({ title, entries, failed, empty, onRead }: { title: string; entries: Entry[] | null; failed: boolean; empty: ReactNode; onRead: (id: string) => void }) {
  return (
    <section className={PANEL} aria-label={title}>
      <h2 className="mb-2 text-sm text-[#f0f6fa]">{title}</h2>
      {!entries ? (
        failed ? (
          <p role="alert" className="text-xs text-red">
            We couldn’t load these. Please refresh the page.
          </p>
        ) : (
          <Muted className="text-xs">Loading…</Muted>
        )
      ) : entries.length === 0 ? (
        <p className="text-xs text-[#9fb4c3]">{empty}</p>
      ) : (
        <ul>
          {entries.map((e) => (
            <Item key={e.id} entry={e} onRead={() => onRead(e.id)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Inbox() {
  const qc = useQueryClient();
  const messages = useListLoopMessages();
  const notifications = useListNotifications();
  const readMessage = useMarkLoopMessageRead({ mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListLoopMessagesQueryKey() }) } });
  const readNotification = useMarkNotificationRead({ mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() }) } });

  return (
    <>
      <Panel
        title="Messages from LOOP"
        entries={messages.data?.status === 200 ? messages.data.data.items.map((m) => ({ ...m, title: m.subject })) : null}
        failed={messages.isError}
        empty={
          <>
            <strong className="text-[#f0f6fa]">Welcome to your LOOP inbox.</strong> You'll receive important account messages and updates from the LOOP team
            here.
          </>
        }
        onRead={(messageId) => readMessage.mutate({ messageId })}
      />
      <Panel
        title="Notifications"
        entries={notifications.data?.status === 200 ? notifications.data.data.items : null}
        failed={notifications.isError}
        empty="Reminders and confirmations will appear here."
        onRead={(notificationId) => readNotification.mutate({ notificationId })}
      />
    </>
  );
}

/** Messages from LOOP, as in the V33 reference. Recruiter messaging arrives with agency access, so it is labelled as coming soon. */
export function MessagesPage() {
  return (
    <MeGate selected="messages" title="Messages" intro="Important account messages and updates from the LOOP team.">
      {() => (
        <div className="grid max-w-[720px] gap-3">
          <Inbox />
          <section className={PANEL}>
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#c5ee5e]">Coming soon</span>
            <h2 className="mb-1 mt-1 text-sm text-[#f0f6fa]">Recruiter messages &amp; call requests</h2>
            <p className="text-xs text-[#9fb4c3]">
              When the agency and consultancy platform launches, you'll be able to receive enquiries and respond to contact requests.
            </p>
          </section>
          <section className={PANEL}>
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#c5ee5e]">Coming soon</span>
            <h2 className="mb-1 mt-1 text-sm text-[#f0f6fa]">My Authorisations — Authority to Represent</h2>
            <p className="text-xs text-[#9fb4c3]">
              Review specific agency representation requests, accept or decline each request and see your history. No agency receives authority
              automatically.
            </p>
          </section>
        </div>
      )}
    </MeGate>
  );
}
