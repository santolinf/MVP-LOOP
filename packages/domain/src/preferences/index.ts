// What a contractor must answer before work preferences can be saved (V33 Preferences step). Shared by web and app.

/** The answers as the screens hold them: pounds as typed, yes/no as chosen. */
export interface PreferenceAnswers {
  targetRate: string;
  minRate: string;
  ir35: string | null;
  umbrella: "yes" | "no" | null;
  umbrellaProvider: string;
  locations: readonly string[];
  otherPlaces: readonly string[];
  /** Text typed in a town search box but not yet chosen from the suggestions. */
  pendingPlace?: string;
  locationsConfirmed: boolean;
  remoteUk: "yes" | "no" | null;
  clearance: "yes" | "no" | null;
  patterns: readonly string[];
  hybridDays: string;
}

/** What stops the answers being saved, worded for the contractor. Empty means ready. */
export function preferenceProblems(d: PreferenceAnswers): string[] {
  const out: string[] = [];
  const target = Number(d.targetRate);
  const min = Number(d.minRate);
  // Blank and invalid are different problems (CF03): say which, so "0" or "-1" is not told to "enter" a rate.
  if (!d.targetRate.trim()) out.push("Enter your target day rate.");
  else if (!(target > 0)) out.push("Your target day rate must be greater than zero.");
  if (!d.minRate.trim()) out.push("Enter your minimum acceptable day rate.");
  else if (!(min > 0)) out.push("Your minimum day rate must be greater than zero.");
  if (target > 0 && min > target) out.push("Your minimum day rate can't be higher than your target day rate.");
  if (!d.ir35) out.push("Choose your IR35 preference.");
  if (d.umbrella === null) out.push("Tell us whether you currently use an umbrella company.");
  else if (d.umbrella === "yes" && !d.umbrellaProvider.trim()) out.push("Enter your umbrella company name.");
  if (d.pendingPlace) out.push(`You typed “${d.pendingPlace}” but haven't chosen it. Select it from the matching suggestions (or clear the box) before continuing.`);
  const hasLocation = d.locations.length > 0 || d.otherPlaces.length > 0;
  if ((d.patterns.includes("HYBRID") || d.patterns.includes("ONSITE")) && !hasLocation)
    out.push("Select at least one work location or enter a town/city for Hybrid or On-site work.");
  else if (!hasLocation) out.push("Select at least one work location or enter a town or city.");
  else if (!d.locationsConfirmed) out.push("Confirm the locations you would consider working.");
  if (d.clearance === null) out.push("Tell us whether you hold security clearance.");
  if (d.patterns.length === 0) out.push("Select at least one work pattern.");
  if (d.patterns.includes("HYBRID") && !d.hybridDays) out.push("Choose the maximum on-site days per week you would accept for hybrid work.");
  if (d.remoteUk === "yes" && d.patterns.length > 0 && !d.patterns.includes("REMOTE"))
    out.push("You said you'd consider fully remote contracts anywhere in the UK, so select Remote as a work pattern too (or change that answer).");
  return out;
}
