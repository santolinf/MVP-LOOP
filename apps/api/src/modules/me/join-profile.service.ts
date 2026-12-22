import { BadRequestException, Inject, Injectable, NotFoundException, Optional } from "@nestjs/common";
import { prisma } from "@loop/db";
import { EMPTY_JOIN_PROFILE, JoinProfileSchema, type JoinProfile } from "@loop/contracts";
import { earliestStart } from "@loop/domain";
import { AuditService } from "../../common/audit.service.js";
import { logger } from "../../common/logger.js";
import { REMINDER_REFRESH, type ReminderRefresher } from "../../common/reminder-refresh.js";
import { NoticeDateProblem, resolveNotice, storedPeriod } from "./notice-answer.js";
import { cachedEarliestStart, sameDay } from "./notice-search.js";
import { ProfileService } from "./profile.service.js";

type Row = NonNullable<Awaited<ReturnType<typeof prisma.contractorJoinProfile.findUnique>>>;

const day = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);

/** Legacy rows only have the free-text field; split it so earlier answers become individual places and nothing is lost. */
const splitPlaces = (text: string | null): string[] =>
  (text ?? "")
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 20);

const placesFrom = (r: Row): string[] =>
  r.otherPlaces.length > 0 ? r.otherPlaces : splitPlaces(r.otherLocations);

/**
 * Rows are written only through validated requests; parsing again guards against hand-edited data.
 *
 * With `now` the notice answer is worked out (`earliestStart`, and `earliestStartDate` becomes the date in force, so a
 * client that reads only that field still shows the right date). Without it, the stored values as they are: that is what
 * the audit trail records, since a calculated date is not something the contractor changed.
 */
function toJoinProfile(r: Row | null, now?: Date): JoinProfile {
  if (!r) return EMPTY_JOIN_PROFILE;
  const period = storedPeriod(r);
  const start = now ? earliestStart({ noticePeriod: period, noticeGiven: r.noticeGiven, fixedDate: day(r.earliestStartDate) }, now) : null;
  const parsed = JoinProfileSchema.safeParse({
    // The title is the confirmed headline; it is merged in by the service, never read from this row.
    title: null,
    preferredRoles: r.preferredRoles,
    additionalRoles: r.additionalRoles,
    linkedinUrl: r.linkedinUrl,
    location: r.location,
    locationConfirmed: r.locationConfirmed,
    noticePeriodText: r.noticePeriodText,
    noticePeriod: period,
    noticeGiven: r.noticeGiven,
    earliestStartDate: start ? start.date : day(r.earliestStartDate),
    ...(start ? { earliestStart: start } : {}),
    targetDayRatePence: r.targetDayRatePence,
    minDayRatePence: r.minDayRatePence,
    usesUmbrella: r.usesUmbrella,
    umbrellaProvider: r.umbrellaProvider,
    workLocations: r.workLocations,
    otherLocations: r.otherLocations,
    otherPlaces: placesFrom(r),
    includeHomeCity: r.includeHomeCity,
    londonAreas: r.londonAreas,
    londonOther: r.londonOther,
    workLocationsConfirmed: r.workLocationsConfirmed,
    remoteUk: r.remoteUk,
    workPatterns: r.workPatterns,
    hybridDays: r.hybridDays,
    occasionalTravel: r.occasionalTravel,
  });
  return parsed.success ? parsed.data : EMPTY_JOIN_PROFILE;
}

/**
 * V33 registration answers (profile review and contract preferences). The professional title is stored as the
 * contractor-confirmed `headline` field, the same row the typed headline uses, so there is one source for it.
 * Saving here is never an availability confirmation.
 */
@Injectable()
export class JoinProfileService {
  // Explicit @Inject: the dev runner (tsx/esbuild) does not emit design:paramtypes metadata.
  constructor(
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ProfileService) private readonly profile: ProfileService,
    @Optional() @Inject(REMINDER_REFRESH) private readonly reminders?: ReminderRefresher,
  ) {}

  private async headline(contractorId: string): Promise<string | null> {
    const row = await prisma.confirmedProfileField.findFirst({
      where: { contractorId, extractionRunId: `manual:${contractorId}`, key: "headline" },
    });
    return row?.value ?? null;
  }

  /** What a client sees: the notice answer is worked out as at `now` (Europe/London date). */
  async get(contractorId: string, now = new Date()): Promise<JoinProfile> {
    const [row, title] = await Promise.all([
      prisma.contractorJoinProfile.findUnique({ where: { contractorId } }),
      this.headline(contractorId),
    ]);
    return { ...toJoinProfile(row, now), title };
  }

  /** What is stored, with nothing calculated. */
  private async stored(contractorId: string): Promise<JoinProfile> {
    const [row, title] = await Promise.all([
      prisma.contractorJoinProfile.findUnique({ where: { contractorId } }),
      this.headline(contractorId),
    ]);
    return { ...toJoinProfile(row), title };
  }

  /** Replaces the whole set. The title is written through the profile service as the headline. Naturally idempotent. */
  async replace(contractorId: string, req: JoinProfile, now = new Date()): Promise<JoinProfile> {
    const exists = await prisma.contractor.findUnique({ where: { id: contractorId }, select: { id: true, employmentSituation: true, searchEarliestStart: true } });
    if (!exists) throw new NotFoundException("Contractor not found");
    const before = await this.stored(contractorId);
    // earliestStart is read-only: a client may send back what it read, and it is ignored.
    const { title, earliestStartDate, ...withCalculated } = req;
    const rest = { ...withCalculated, earliestStart: undefined };
    delete rest.earliestStart;
    let notice;
    try {
      notice = resolveNotice(
        { noticePeriod: rest.noticePeriod, noticeGiven: rest.noticeGiven, earliestStartDate, noticePeriodText: rest.noticePeriodText },
        {
          noticePeriod: before.noticePeriod,
          noticeGiven: before.noticeGiven,
          earliestStartDate: before.earliestStartDate,
          noticePeriodText: before.noticePeriodText,
        },
        now,
      );
    } catch (e) {
      if (e instanceof NoticeDateProblem) throw new BadRequestException(e.message);
      throw e;
    }
    // Places are the structured source; the legacy text mirrors them so older readers (admin, export) still see the answer.
    // An older client sends only the free text: split it so its answer still becomes places.
    const places = [...new Set(rest.otherPlaces.length > 0 ? rest.otherPlaces.map((p) => p.trim()).filter(Boolean) : splitPlaces(rest.otherLocations))].slice(0, 20);
    const data = { ...rest, otherPlaces: places, otherLocations: places.length > 0 ? places.join(", ").slice(0, 200) : null, noticePeriod: notice.noticePeriod, noticeGiven: notice.noticeGiven, noticePeriodText: notice.noticePeriodText, earliestStartDate: notice.earliestStartDate ? new Date(`${notice.earliestStartDate}T00:00:00Z`) : null };
    if (title !== before.title) {
      const typed = await this.profile.get(contractorId);
      await this.profile.replace(contractorId, { headline: title, skills: typed.skills });
    }
    await prisma.contractorJoinProfile.upsert({ where: { contractorId }, create: { contractorId, ...data }, update: data });
    const after = await this.stored(contractorId);
    // The date search may rely on follows the answer just saved. Done here rather than waiting for the hourly sweep.
    const start = cachedEarliestStart(exists.employmentSituation, { ...notice, earliestStartDate: notice.earliestStartDate ? new Date(`${notice.earliestStartDate}T00:00:00Z`) : null }, now);
    if (!sameDay(exists.searchEarliestStart, start)) await prisma.contractor.update({ where: { id: contractorId }, data: { searchEarliestStart: start } });
    await this.audit.record({
      actorId: contractorId,
      entityType: "Contractor",
      entityId: contractorId,
      action: "profile.join.updated",
      before,
      after,
    });
    // A new answer can end the reminders that asked about the old one (or start new ones). A failure must not undo the save.
    try {
      await this.reminders?.refresh(contractorId, now);
    } catch (e) {
      logger.error({ contractorId, err: e instanceof Error ? e.name : "unknown" }, "reminder refresh failed after notice save");
    }
    return this.get(contractorId, now);
  }
}
