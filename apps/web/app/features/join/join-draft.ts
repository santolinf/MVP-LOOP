// The account page's typed answers, kept in sessionStorage so they survive a reload (someone leaving to read their code,
// including inside an in-app browser). Nothing here is a source of truth: the server holds what was sent with the code.
const ACCOUNT_KEY = "loop.join.account";

export interface ProfileDraft {
  fullName: string;
  title: string;
  /** Always three entries; blanks are dropped on save. */
  preferredRoles: [string, string, string];
  /** Comma separated, as typed. */
  skills: string;
  additionalRoles: string;
  linkedin: string;
  location: string;
  locationConfirmed: boolean;
  /** Whether the home city counts as a place the contractor would consider working. */
  includeHomeCity: boolean;
}

export const EMPTY_PROFILE: ProfileDraft = {
  fullName: "",
  title: "",
  preferredRoles: ["", "", ""],
  skills: "",
  additionalRoles: "",
  linkedin: "",
  location: "",
  locationConfirmed: false,
  includeHomeCity: true,
};

export interface AccountDraft {
  fullName: string;
  email: string;
  mobile: string;
  introduced: "yes" | "no" | null;
  introducer: string;
  /** The invite link's code, kept here so it survives being dropped from storage when the registrant says No. */
  linkCode: string | null;
  terms: boolean;
  offers: boolean;
  /** The address a code was last sent to, so a reload still accepts it. */
  sentTo: string | null;
}

export const EMPTY_ACCOUNT: AccountDraft = { fullName: "", email: "", mobile: "", introduced: null, introducer: "", linkCode: null, terms: false, offers: false, sentTo: null };

export function readAccountDraft(): AccountDraft {
  if (typeof sessionStorage === "undefined") return EMPTY_ACCOUNT;
  try {
    return { ...EMPTY_ACCOUNT, ...JSON.parse(sessionStorage.getItem(ACCOUNT_KEY) ?? "{}") } as AccountDraft;
  } catch {
    return EMPTY_ACCOUNT;
  }
}

export function writeAccountDraft(value: AccountDraft) {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(ACCOUNT_KEY, JSON.stringify(value));
  } catch {
    // Storage can be blocked; the draft then lasts only as long as the page.
  }
}

export function clearAccountDraft() {
  if (typeof sessionStorage === "undefined") return;
  sessionStorage.removeItem(ACCOUNT_KEY);
}
