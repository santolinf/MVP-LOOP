import { Body, Controller, HttpCode, Inject, Post, Req } from "@nestjs/common";
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto, ZodValidationPipe } from "nestjs-zod";
import { UnsubscribeRequestSchema, UnsubscribeResultSchema } from "@loop/contracts";
import { ConsentService } from "../consent/consent.service.js";
import { UNSUBSCRIBE_SETTINGS, verifyUnsubscribeToken, type UnsubscribeSettings } from "./unsubscribe-link.js";

class UnsubscribeDto extends createZodDto(UnsubscribeRequestSchema) {}
class UnsubscribeResultDto extends createZodDto(UnsubscribeResultSchema) {}

/** Public and exempt from the CSRF check: the signed link token is the only credential. */
@ApiTags("unsubscribe")
@Controller("unsubscribe")
export class UnsubscribeController {
  // Explicit @Inject: the dev runner (tsx/esbuild) does not emit design:paramtypes metadata.
  constructor(
    @Inject(UNSUBSCRIBE_SETTINGS) private readonly settings: UnsubscribeSettings,
    @Inject(ConsentService) private readonly consents: ConsentService,
  ) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({ operationId: "unsubscribe", summary: "Stop LOOP marketing emails from an emailed link" })
  @ApiBody({ type: UnsubscribeDto })
  @ApiOkResponse({ type: UnsubscribeResultDto })
  async unsubscribe(@Body(new ZodValidationPipe(UnsubscribeDto)) body: UnsubscribeDto, @Req() req: { ip?: string }): Promise<UnsubscribeResultDto> {
    const contractorId = verifyUnsubscribeToken(body.token, this.settings.secret);
    if (!contractorId) return { unsubscribed: false };
    await this.consents.update(contractorId, { changes: [{ purpose: "LOOP_MARKETING", granted: false }] }, req.ip);
    return { unsubscribed: true };
  }
}
