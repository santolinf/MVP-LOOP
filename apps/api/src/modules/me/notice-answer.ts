import { NOTICE_PERIOD_LABELS, addLondonDays, isNoticePeriod, londonDate, MAX_FUTURE_DATE_DAYS, parseNoticeText, type NoticePeriod } from "@loop/domain";

/** The notice answer as held: the three columns and the older free text. */
export interface NoticeAnswer {
  noticePeriod: NoticePeriod | null;
  noticeGiven: boolean | null;
  /** The fixed start date, YYYY-MM-DD. */
  earliestStartDate: string | null;
  noticePeriodText: string | null;
}

/** What a client sent in a join-profile save. */
export interface IncomingNotice {
  noticePeriod: string | null;
  noticeGiven: boolean | null;
  earliestStartDate: string | null;
  noticePeriodText: string | null;
}

/**
 * The period a stored row means. Rows from before notice periods were structured hold only free text: it counts where it
 * means exactly one option, and is otherwise unknown (the contractor is asked rather than guessed at).
 */
export function storedPeriod(row: { noticePeriod: string | null; noticePeriodText: string | null }): NoticePeriod | null {
  return isNoticePeriod(row.noticePeriod) ? row.noticePeriod : parseNoticeText(row.noticePeriodText);
}

export class NoticeDateProblem extends Error {}

/**
 * Works out what to store when a join profile is saved. Three kinds of client can send it:
 *
 * - A current client changes `noticePeriod`: that is the answer, and the older text is written from it.
 * - An older client (the first TestFlight build) knows only the text. It sends back the new fields as it read them, so
 *   when only the text has changed the text is the answer: read exactly or dropped, and `noticeGiven` goes back to
 *   unanswered because that client never asked.
 * - Nothing about the period changed (any other save, or only `noticeGiven` or the date): the stored period stays.
 *
 * A date is stored only once notice has been given (or while that is unanswered, for older clients' dates). While notice
 * has not been given the date is calculated, so any date sent back with it is discarded.
 */
export function resolveNotice(incoming: IncomingNotice, stored: NoticeAnswer, now: Date): NoticeAnswer {
  const before = storedPeriod(stored);
  const sentPeriod = isNoticePeriod(incoming.noticePeriod) ? incoming.noticePeriod : null;
  const textChanged = (incoming.noticePeriodText ?? null) !== (stored.noticePeriodText ?? null);

  if (sentPeriod !== before) {
    return finish(sentPeriod, sentPeriod ? NOTICE_PERIOD_LABELS[sentPeriod] : null, incoming.noticeGiven, incoming.earliestStartDate, stored, now);
  }
  if (textChanged) {
    const read = parseNoticeText(incoming.noticePeriodText);
    return {
      noticePeriod: read,
      noticePeriodText: incoming.noticePeriodText ? (read ? NOTICE_PERIOD_LABELS[read] : incoming.noticePeriodText) : null,
      noticeGiven: null,
      earliestStartDate: incoming.noticePeriodText ? incoming.earliestStartDate : null,
    };
  }
  return finish(before, stored.noticePeriodText, incoming.noticeGiven, incoming.earliestStartDate, stored, now);
}

function finish(
  period: NoticePeriod | null,
  text: string | null,
  given: boolean | null,
  date: string | null,
  stored: NoticeAnswer,
  now: Date,
): NoticeAnswer {
  if (given === false) return { noticePeriod: period, noticePeriodText: text, noticeGiven: false, earliestStartDate: null };
  if (given === true && date && date !== stored.earliestStartDate) {
    if (date < londonDate(now)) throw new NoticeDateProblem("Earliest start date cannot be in the past");
    if (date > londonDate(addLondonDays(now, MAX_FUTURE_DATE_DAYS))) throw new NoticeDateProblem("Earliest start date is too far in the future");
  }
  return { noticePeriod: period, noticePeriodText: text, noticeGiven: given, earliestStartDate: date };
}
