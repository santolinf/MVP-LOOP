import { z } from "zod";

// OpenAPI 3.0 nullable form; keeps Orval from emitting string[] / unions.
const nullableDate = () => z.string().date().nullable().meta({ type: "string", format: "date", nullable: true } as never);
const nullableBool = () => z.boolean().nullable().meta({ type: "boolean", nullable: true } as never);

/** Mirrors WORK_LOCATIONS, LONDON_AREAS and WORK_PATTERNS in @loop/domain. */
export const WorkLocationSchema = z.enum([
  "ANYWHERE",
  "LONDON",
  "SOUTH_EAST",
  "SOUTH_WEST",
  "MIDLANDS",
  "NORTH_WEST",
  "NORTH_EAST",
  "YORKSHIRE",
  "SCOTLAND",
  "WALES",
  "NORTHERN_IRELAND",
]);
export const LondonAreaSchema = z.enum(["ANYWHERE_LONDON", "CENTRAL", "NORTH", "SOUTH", "EAST", "WEST"]);
export const WorkPatternChoiceSchema = z.enum(["REMOTE", "HYBRID", "ONSITE"]);

export const OccasionalTravelSchema = z.enum(["YES", "NO", "DEPENDS"]);

const distinct = <T extends z.ZodTypeAny>(item: T, max: number) =>
  z.array(item).max(max).refine((a) => new Set(a).size === a.length, "Duplicate values");

/** Mirrors NOTICE_PERIODS in @loop/domain (a test keeps them in step). Four weeks and one calendar month are different. */
export const JoinNoticePeriodSchema = z.enum([
  "NONE",
  "ONE_WEEK",
  "TWO_WEEKS",
  "FOUR_WEEKS",
  "ONE_MONTH",
  "SIX_WEEKS",
  "EIGHT_WEEKS",
  "TWO_MONTHS",
  "THREE_MONTHS",
  "SIX_MONTHS",
]);
export type JoinNoticePeriod = z.infer<typeof JoinNoticePeriodSchema>;

/** Mirrors EarliestStartState in @loop/domain. */
export const EarliestStartStateSchema = z.enum(["ROLLING", "FIXED", "FIXED_PASSED", "NEEDS_CONFIRMATION"]);

/**
 * The earliest possible start date as the server works it out. Read-only: a value sent back is ignored, so a client that
 * sends a whole GET response back with its changes is accepted. Clients show it and never calculate it themselves.
 */
export const EarliestStartSchema = z.object({
  date: nullableDate(),
  state: EarliestStartStateSchema,
});
export type EarliestStart = z.infer<typeof EarliestStartSchema>;

/** The max day rate accepted, in pence (GBP 5,000). Money is always integer pence. */
export const MAX_DAY_RATE_PENCE = 500_000;

/**
 * Everything the V33 registration journey collects that is not already a typed headline/skills, security
 * clearance or IR35 status. PUT replaces the whole set; unknown keys are rejected. Completeness is decided by
 * the domain at GO LIVE, so a partly filled set can be saved.
 */
export const JoinProfileSchema = z
  .object({
    /** Professional title. Also stored as the confirmed headline. */
    title: z.string().trim().min(1).max(200).nullable().meta({ type: "string", nullable: true } as never),
    preferredRoles: z.array(z.string().trim().min(1).max(120)).max(3),
    additionalRoles: z.string().trim().min(1).max(300).nullable().meta({ type: "string", nullable: true } as never),
    linkedinUrl: z.string().trim().url().max(300).nullable().meta({ type: "string", nullable: true } as never),
    location: z.string().trim().min(1).max(120).nullable().meta({ type: "string", nullable: true } as never),
    locationConfirmed: z.boolean(),
    /**
     * Older free text such as "4 weeks". Kept so older clients and readers still see an answer: the server fills it from
     * `noticePeriod`. A client that changes only this text (an older app) has it read, and anything it cannot read exactly
     * is dropped so the contractor is asked again.
     */
    noticePeriodText: z.string().trim().min(1).max(60).nullable().meta({ type: "string", nullable: true } as never),
    /** The chosen notice period (permanent employees). Null until chosen. */
    noticePeriod: JoinNoticePeriodSchema.nullable().default(null).meta({ type: "string", enum: JoinNoticePeriodSchema.options, nullable: true } as never),
    /** Whether notice has been handed in. Null until answered; nothing rolls while it is null. */
    noticeGiven: z.boolean().nullable().default(null).meta({ type: "boolean", nullable: true } as never),
    /**
     * Earliest possible start (permanent employees). Written as the fixed date, and only used once `noticeGiven` is true.
     * Read back as the date in force: calculated while notice has not been given. Contractors between contracts use
     * availableFrom on /me.
     */
    earliestStartDate: nullableDate(),
    /** Read-only. How `earliestStartDate` was arrived at, and whether a fixed date has passed. */
    earliestStart: EarliestStartSchema.optional(),
    targetDayRatePence: z.number().int().min(1).max(MAX_DAY_RATE_PENCE).nullable().meta({ type: "integer", nullable: true } as never),
    minDayRatePence: z.number().int().min(1).max(MAX_DAY_RATE_PENCE).nullable().meta({ type: "integer", nullable: true } as never),
    usesUmbrella: nullableBool(),
    umbrellaProvider: z.string().trim().min(1).max(120).nullable().meta({ type: "string", nullable: true } as never),
    workLocations: distinct(WorkLocationSchema, 11),
    otherLocations: z.string().trim().min(1).max(200).nullable().meta({ type: "string", nullable: true } as never),
    /** Individually chosen additional towns/cities. Optional on input so older clients keep working; `otherLocations` is derived from it. */
    otherPlaces: distinct(z.string().trim().min(1).max(60), 20).default([]),
    /** Whether the home city (`location`) counts as a working location. Defaults to true; the contractor can opt out. */
    includeHomeCity: z.boolean().default(true),
    londonAreas: distinct(LondonAreaSchema, 6),
    londonOther: z.string().trim().min(1).max(200).nullable().meta({ type: "string", nullable: true } as never),
    workLocationsConfirmed: z.boolean(),
    remoteUk: nullableBool(),
    workPatterns: distinct(WorkPatternChoiceSchema, 3),
    hybridDays: z.number().int().min(1).max(4).nullable().meta({ type: "integer", nullable: true } as never),
    /** Occasional travel for client meetings. Null = not answered; never assume willingness to travel. */
    occasionalTravel: OccasionalTravelSchema.nullable().default(null).meta({ type: "string", enum: ["YES", "NO", "DEPENDS"], nullable: true } as never),
  })
  .strict();
export type JoinProfile = z.infer<typeof JoinProfileSchema>;

export const EMPTY_JOIN_PROFILE: JoinProfile = {
  title: null,
  preferredRoles: [],
  additionalRoles: null,
  linkedinUrl: null,
  location: null,
  locationConfirmed: false,
  noticePeriodText: null,
  noticePeriod: null,
  noticeGiven: null,
  earliestStartDate: null,
  targetDayRatePence: null,
  minDayRatePence: null,
  usesUmbrella: null,
  umbrellaProvider: null,
  workLocations: [],
  otherLocations: null,
  otherPlaces: [],
  includeHomeCity: true,
  londonAreas: [],
  londonOther: null,
  workLocationsConfirmed: false,
  remoteUk: null,
  workPatterns: [],
  hybridDays: null,
  occasionalTravel: null,
};
