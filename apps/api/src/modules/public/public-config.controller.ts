import { randomUUID } from "node:crypto";
import { Body, Controller, Get, HttpCode, Inject, Post, Put, Req, Res } from "@nestjs/common";
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto, ZodValidationPipe } from "nestjs-zod";
import { InvitationOpenedResultSchema, InvitationOpenedSchema, PublicConfigSchema, VisitCountingSchema } from "@loop/contracts";
import { sourceFromTag } from "@loop/domain";
import { loadEnv } from "../../config/index.js";
import { forgetVisit, NO_COUNT_COOKIE, NO_COUNT_DAYS, recordLinkOpened, VISITOR_COOKIE, VISITOR_DAYS, visitFrom } from "../funnel/funnel-record.js";
import { PublicConfigService } from "./public-config.service.js";

class PublicConfigDto extends createZodDto(PublicConfigSchema) {}

class InvitationOpenedDto extends createZodDto(InvitationOpenedSchema) {}
class InvitationOpenedResultDto extends createZodDto(InvitationOpenedResultSchema) {}
class VisitCountingDto extends createZodDto(VisitCountingSchema) {}

type VisitReq = { contractorId?: string; headers: Record<string, string | string[] | undefined> };
type CookieRes = { cookie(name: string, value: string, options: Record<string, unknown>): void };

const cookie = (maxAgeDays: number) => ({
  httpOnly: true,
  sameSite: "lax",
  secure: loadEnv().NODE_ENV === "production",
  path: "/",
  maxAge: maxAgeDays * 86_400_000,
});

@ApiTags("public")
@Controller("public")
export class PublicConfigController {
  constructor(@Inject(PublicConfigService) private readonly config: PublicConfigService) {}

  @Get("config")
  @ApiOperation({ operationId: "getPublicConfig" })
  @ApiOkResponse({ type: PublicConfigDto })
  get(): Promise<PublicConfigDto> {
    return this.config.get();
  }

  /** Sets the random visitor cookie (30 days) and notes the first invitation link opened. Signed-in visitors are not counted. */
  @Post("invitations/opened")
  @HttpCode(200)
  @ApiBody({ type: InvitationOpenedDto })
  @ApiOperation({ operationId: "invitationOpened" })
  @ApiOkResponse({ type: InvitationOpenedResultDto })
  async opened(
    @Body(new ZodValidationPipe(InvitationOpenedDto)) body: InvitationOpenedDto,
    @Req() req: VisitReq,
    @Res({ passthrough: true }) res: CookieRes,
  ): Promise<InvitationOpenedResultDto> {
    const visit = visitFrom(req.headers);
    if (!req.contractorId && !visit.optedOut) {
      const visitorId = visit.visitorId ?? randomUUID();
      res.cookie(VISITOR_COOKIE, visitorId, cookie(VISITOR_DAYS));
      await recordLinkOpened(visitorId, sourceFromTag(body.source), visit.userAgent);
    }
    return { ok: true };
  }

  @Get("visit-counting")
  @ApiOperation({ operationId: "getVisitCounting" })
  @ApiOkResponse({ type: VisitCountingDto })
  visitCounting(@Req() req: VisitReq): VisitCountingDto {
    return { counted: !visitFrom(req.headers).optedOut };
  }

  /** "Don't count my visit" on the Privacy page, and its undo. */
  @Put("visit-counting")
  @ApiOperation({ operationId: "setVisitCounting" })
  @ApiBody({ type: VisitCountingDto })
  @ApiOkResponse({ type: VisitCountingDto })
  async setVisitCounting(
    @Body(new ZodValidationPipe(VisitCountingDto)) body: VisitCountingDto,
    @Req() req: VisitReq,
    @Res({ passthrough: true }) res: CookieRes,
  ): Promise<VisitCountingDto> {
    if (body.counted) {
      res.cookie(NO_COUNT_COOKIE, "", cookie(0));
    } else {
      await forgetVisit(visitFrom(req.headers).visitorId, req.contractorId);
      res.cookie(NO_COUNT_COOKIE, "1", cookie(NO_COUNT_DAYS));
      res.cookie(VISITOR_COOKIE, "", cookie(0));
    }
    return { counted: body.counted };
  }
}
