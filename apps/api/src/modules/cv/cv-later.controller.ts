import { Body, Controller, HttpCode, Inject, Param, ParseUUIDPipe, Post, Req } from "@nestjs/common";
import { ApiBody, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from "@nestjs/swagger";
import { createZodDto, ZodValidationPipe } from "nestjs-zod";
import {
  CvDeferResultSchema,
  CvLinkPresignRequestSchema,
  CvLinkStatusSchema,
  CvLinkTokenSchema,
  CvPresignResponseSchema,
  CvUploadStatusSchema,
  UnsubscribeRequestSchema,
  UnsubscribeResultSchema,
} from "@loop/contracts";
import { CurrentContractor } from "../me/current-contractor.js";
import { CvLaterService } from "./cv-later.service.js";
import { CvReminderService } from "./cv-reminder.service.js";

class CvDeferResultDto extends createZodDto(CvDeferResultSchema) {}
class CvLinkTokenDto extends createZodDto(CvLinkTokenSchema) {}
class CvLinkPresignDto extends createZodDto(CvLinkPresignRequestSchema) {}
class CvLinkStatusDto extends createZodDto(CvLinkStatusSchema) {}
class CvLinkPresignResponseDto extends createZodDto(CvPresignResponseSchema) {}
class CvLinkUploadStatusDto extends createZodDto(CvUploadStatusSchema) {}

class StopCvRemindersDto extends createZodDto(UnsubscribeRequestSchema) {}
class StopCvRemindersResultDto extends createZodDto(UnsubscribeResultSchema) {}

/** Issue #41. The cv-links routes are public: the token in the body is the only credential (and is exempt from CSRF). */
@ApiTags("cv")
@Controller()
export class CvLaterController {
  constructor(
    @Inject(CvLaterService) private readonly later: CvLaterService,
    @Inject(CvReminderService) private readonly reminders: CvReminderService,
  ) {}

  @Post("cv-links/stop-reminders")
  @HttpCode(200)
  @ApiBody({ type: StopCvRemindersDto })
  @ApiOperation({ operationId: "stopCvReminders", summary: "Stop the add-your-CV reminders from an emailed link" })
  @ApiOkResponse({ type: StopCvRemindersResultDto })
  async stopReminders(@Body(new ZodValidationPipe(StopCvRemindersDto)) body: StopCvRemindersDto): Promise<StopCvRemindersResultDto> {
    return { unsubscribed: await this.reminders.stop(body.token) };
  }

  @Post("me/cv/defer")
  @HttpCode(200)
  @ApiOperation({ operationId: "deferMyCv", summary: "Add the CV later; emails an upload link once" })
  @ApiOkResponse({ type: CvDeferResultDto })
  async defer(@CurrentContractor() id: string): Promise<CvDeferResultDto> {
    await this.later.defer(id);
    return { deferred: true };
  }

  @Post("cv-links/status")
  @HttpCode(200)
  @ApiBody({ type: CvLinkTokenDto })
  @ApiOperation({ operationId: "getCvLinkStatus", summary: "What an emailed upload link can still do" })
  @ApiOkResponse({ type: CvLinkStatusDto })
  async status(@Body(new ZodValidationPipe(CvLinkTokenDto)) body: CvLinkTokenDto): Promise<CvLinkStatusDto> {
    return { state: await this.later.state(body.token) };
  }

  @Post("cv-links/uploads")
  @HttpCode(200)
  @ApiBody({ type: CvLinkPresignDto })
  @ApiOperation({ operationId: "presignCvLinkUpload" })
  @ApiOkResponse({ type: CvLinkPresignResponseDto })
  presign(@Body(new ZodValidationPipe(CvLinkPresignDto)) body: CvLinkPresignDto, @Req() req: { ip?: string }): Promise<CvLinkPresignResponseDto> {
    const { token, ...input } = body;
    return this.later.presign(token, input, req.ip);
  }

  @Post("cv-links/uploads/:id/complete")
  @HttpCode(200)
  @ApiParam({ name: "id", type: String })
  @ApiBody({ type: CvLinkTokenDto })
  @ApiOperation({ operationId: "completeCvLinkUpload" })
  @ApiOkResponse({ type: CvLinkUploadStatusDto })
  complete(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(CvLinkTokenDto)) body: CvLinkTokenDto,
  ): Promise<CvLinkUploadStatusDto> {
    return this.later.complete(body.token, id);
  }
}
