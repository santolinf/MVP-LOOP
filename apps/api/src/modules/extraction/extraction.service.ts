import { ConflictException, HttpException, HttpStatus, Inject, Injectable, NotFoundException, Optional } from "@nestjs/common";
import { prisma } from "@loop/db";
import { RUN_ERROR_TIMED_OUT, describeFailure, isStalePending } from "@loop/domain";
import type { ExtractedField, ExtractionReview } from "@loop/contracts";
import { ExtractionFieldKeySchema } from "@loop/contracts";
import { AuditService } from "../../common/audit.service.js";
import { loadEnv } from "../../config/index.js";
import { CV_EXTRACT_JOB, CV_EXTRACT_SEND_OPTIONS } from "../../jobs/cv-extract.job.js";
import type { CvOwner } from "../cv/eligibility.service.js";
import { JOB_QUEUE, type JobQueue } from "../cv/job-queue.service.js";

export const RETRY_AUDIT_ACTION = "EXTRACTION_RETRIED";

/** Injection token for an optional settings override (tests). Never provided in the app, so the environment is used. */
export const EXTRACTION_CONFIG = Symbol("EXTRACTION_CONFIG");

/** The two settings the service reads; injectable so tests need no environment. */
export interface ExtractionServiceConfig {
  EXTRACTION_DEADLINE_MS: number;
  EXTRACTION_MANUAL_RETRIES: number;
}

interface StoredField {
  id: string;
  key: string;
  value: string;
  sourceExcerpt: string;
  confidence: number;
}

function storedFields(json: unknown): StoredField[] {
  if (!Array.isArray(json)) return [];
  const out: StoredField[] = [];
  for (const raw of json) {
    const f = raw as Partial<StoredField> | null;
    const key = ExtractionFieldKeySchema.safeParse(f?.key);
    if (!f || !key.success || typeof f.id !== "string" || typeof f.value !== "string") continue;
    out.push({
      id: f.id,
      key: key.data,
      value: f.value,
      sourceExcerpt: String(f.sourceExcerpt ?? ""),
      confidence: Number(f.confidence ?? 0),
    });
  }
  return out;
}

/** A5: AI suggestions live in ExtractionRun; contractor-confirmed values live in ConfirmedProfileField. */
@Injectable()
export class ExtractionService {
  constructor(
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(JOB_QUEUE) private readonly jobs: JobQueue,
    // Explicit token: an interface-typed parameter has no runtime type, so Nest cannot resolve it from metadata.
    @Optional() @Inject(EXTRACTION_CONFIG) private readonly configOverride?: ExtractionServiceConfig,
  ) {}

  private get config(): ExtractionServiceConfig {
    return this.configOverride ?? loadEnv();
  }

  private async findOwnedUpload(owner: CvOwner, uploadId: string) {
    const where = owner.contractorId
      ? { id: uploadId, contractorId: owner.contractorId }
      : { id: uploadId, draftId: owner.draftId };
    const upload = await prisma.cvUpload.findFirst({ where });
    if (!upload) throw new NotFoundException("Upload not found");
    return upload;
  }

  async getReview(owner: CvOwner, uploadId: string): Promise<ExtractionReview> {
    const upload = await this.findOwnedUpload(owner, uploadId);
    const run = await prisma.extractionRun.findUnique({ where: { cvUploadId: upload.id } });
    if (!run || run.status === "PENDING") {
      // A run that is still PENDING well past the deadline will not finish by itself (lost job, crashed worker): report
      // it as timed out so the contractor is never left on the reading screen.
      const startedAt = run?.createdAt ?? upload.completedAt ?? upload.createdAt;
      if (isStalePending(startedAt, new Date(), this.config.EXTRACTION_DEADLINE_MS)) return this.failedReview(upload.id, RUN_ERROR_TIMED_OUT);
      // Past the server's own stale limit (deadline + 30 s), so the client normally hears "timed out" from here first.
      return { uploadId, status: "PENDING", fields: [], waitMs: this.config.EXTRACTION_DEADLINE_MS + 60_000 };
    }
    if (run.status !== "READY") return this.failedReview(upload.id, run.error);

    const confirmed = await prisma.confirmedProfileField.findMany({ where: { extractionRunId: run.id } });
    const byField = new Map(confirmed.map((c) => [c.fieldId, c.value]));
    const fields: ExtractedField[] = storedFields(run.fields).map((f) => ({
      id: f.id,
      key: f.key as ExtractedField["key"],
      suggestedValue: f.value,
      sourceExcerpt: f.sourceExcerpt,
      confidence: f.confidence,
      confirmedValue: byField.get(f.id) ?? null,
    }));
    return { uploadId, status: "READY", fields };
  }

  private async retriesUsed(uploadId: string): Promise<number> {
    return prisma.auditEvent.count({ where: { entityType: "CvUpload", entityId: uploadId, action: RETRY_AUDIT_ACTION } });
  }

  /** The recoverable-failure view: why, whether Retry can help, and how many presses remain. */
  private async failedReview(uploadId: string, error: string | null): Promise<ExtractionReview> {
    const described = describeFailure(error);
    const retriesLeft = Math.max(0, this.config.EXTRACTION_MANUAL_RETRIES - (await this.retriesUsed(uploadId)));
    return { uploadId, status: "COULD_NOT_READ", fields: [], reason: described.reason, retryable: described.retryable && retriesLeft > 0, retriesLeft };
  }

  /**
   * Retry the AI step for a CV that is already stored: nothing is uploaded again and the CV, earlier confirmations and
   * anything the contractor typed are untouched. Only a failed (or stuck) run can be retried, a limited number of times,
   * and a queue singleton key stops duplicate runs from rapid presses.
   */
  async retry(owner: CvOwner, uploadId: string): Promise<ExtractionReview> {
    const upload = await this.findOwnedUpload(owner, uploadId);
    if (upload.status !== "READY") throw new ConflictException("This CV is not ready to be read yet");
    const run = await prisma.extractionRun.findUnique({ where: { cvUploadId: upload.id } });
    const startedAt = run?.createdAt ?? upload.completedAt ?? upload.createdAt;
    const stuck = (!run || run.status === "PENDING") && isStalePending(startedAt, new Date(), this.config.EXTRACTION_DEADLINE_MS);
    const failed = run?.status === "COULD_NOT_READ" && describeFailure(run.error).retryable;
    if (!stuck && !failed) throw new ConflictException("This CV cannot be retried");
    if ((await this.retriesUsed(upload.id)) >= this.config.EXTRACTION_MANUAL_RETRIES)
      throw new HttpException("No retries left for this CV. You can enter your details yourself.", HttpStatus.TOO_MANY_REQUESTS);

    const reset = { status: "PENDING", fields: [] as never, error: null, completedAt: null, createdAt: new Date() };
    if (run) {
      // Conditional on the state we just read, so two quick presses cannot both reset the run.
      const claimed = await prisma.extractionRun.updateMany({ where: { id: run.id, status: run.status }, data: reset });
      if (claimed.count !== 1) throw new ConflictException("This CV is already being read again");
    } else {
      await prisma.extractionRun.create({ data: { cvUploadId: upload.id, contractorId: upload.contractorId, ...reset } });
    }
    await this.audit.record({
      actorId: owner.contractorId ?? undefined,
      entityType: "CvUpload",
      entityId: upload.id,
      action: RETRY_AUDIT_ACTION,
      after: { previous: run?.error ?? (stuck ? RUN_ERROR_TIMED_OUT : null) },
    });
    await this.jobs.send(CV_EXTRACT_JOB, { uploadId: upload.id }, { ...CV_EXTRACT_SEND_OPTIONS, singletonKey: upload.id });
    return this.getReview(owner, uploadId);
  }

  /**
   * Confirm the suggestion as-is, or edit it by supplying a value. Anonymous draft owners may confirm too
   * (the journey reviews the CV before registration); their confirmations move to the contractor on adoption.
   */
  async confirmField(
    owner: CvOwner,
    uploadId: string,
    fieldId: string,
    value: string | undefined,
  ): Promise<ExtractedField> {
    const upload = await this.findOwnedUpload(owner, uploadId);
    const run = await prisma.extractionRun.findUnique({ where: { cvUploadId: upload.id } });
    const field = run?.status === "READY" ? storedFields(run.fields).find((f) => f.id === fieldId) : undefined;
    if (!run || !field) throw new NotFoundException("Field not found");
    // Phase 7: a replacement CV never writes confirmed data directly; its differences go through the change review.
    const version = owner.contractorId ? await prisma.cvVersion.findUnique({ where: { cvUploadId: upload.id } }) : null;
    if (version && version.versionNumber > 1) throw new ConflictException("Review the changes from your new CV instead");

    const final = value ?? field.value;
    const contractorId = owner.contractorId ?? null;
    const draftId = owner.contractorId ? null : (owner.draftId ?? null);
    const before = await prisma.confirmedProfileField.findUnique({
      where: { extractionRunId_fieldId: { extractionRunId: run.id, fieldId } },
    });
    const row = await prisma.confirmedProfileField.upsert({
      where: { extractionRunId_fieldId: { extractionRunId: run.id, fieldId } },
      create: {
        contractorId,
        draftId,
        extractionRunId: run.id,
        fieldId,
        key: field.key,
        value: final,
        edited: final !== field.value,
      },
      update: { value: final, edited: final !== field.value },
    });
    await this.audit.record({
      actorId: contractorId ?? undefined,
      entityType: "ConfirmedProfileField",
      entityId: row.id,
      action: before ? "PROFILE_FIELD_RECONFIRMED" : "PROFILE_FIELD_CONFIRMED",
      before: before ? { value: before.value, edited: before.edited } : undefined,
      after: { key: field.key, value: row.value, edited: row.edited, ...(draftId ? { draftId } : {}) },
    });
    return {
      id: field.id,
      key: field.key as ExtractedField["key"],
      suggestedValue: field.value,
      sourceExcerpt: field.sourceExcerpt,
      confidence: field.confidence,
      confirmedValue: row.value,
    };
  }
}
