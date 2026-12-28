export const FOUNDING_CHECK = Symbol("FOUNDING_CHECK");

/**
 * Lets the me module ask for a Founding place to be re-checked after a confirmation, without importing the founding
 * service: that service already imports the me module's facts, so a direct import would be circular.
 */
export interface FoundingCheck {
  allocateIfEligible(contractorId: string, now: Date): Promise<number | null>;
}
