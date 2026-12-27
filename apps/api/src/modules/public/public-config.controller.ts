import { randomUUID } from "node:crypto";
import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from "@nestjs/common";
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto, ZodValidationPipe } from "nestjs-zod";
import { InvitationOpenedResultSchema, InvitationOpenedSchema, PublicConfigSchema } from "@loop/contracts";
import { sourceFromTag } from "@loop/domain";
import { loadEnv } from "../../config/index.js";
import { recordLinkOpened, VISITOR_COOKIE, VISITOR_DAYS, visitFrom } from "../funnel/funnel-record.js";
import { PublicConfigService } from "./public-config.service.js";

class PublicConfigDto extends createZodDto(PublicConfigSchema) {}

class InvitationOpenedDto extends createZodDto(InvitationOpenedSchema) {}
class InvitationOpenedResultDto extends createZodDto(InvitationOpenedResultSchema) {}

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
    @Req() req: { contractorId?: string; headers: Record<string, string | string[] | undefined> },
    @Res({ passthrough: true }) res: { cookie(name: string, value: string, options: Record<string, unknown>): void },
  ): Promise<InvitationOpenedResultDto> {
    if (!req.contractorId) {
      const visit = visitFrom(req.headers);
      const visitorId = visit.visitorId ?? randomUUID();
      res.cookie(VISITOR_COOKIE, visitorId, { httpOnly: true, sameSite: "lax", secure: loadEnv().NODE_ENV === "production", path: "/", maxAge: VISITOR_DAYS * 86_400_000 });
      await recordLinkOpened(visitorId, sourceFromTag(body.source), visit.userAgent);
    }
    return { ok: true };
  }
}
