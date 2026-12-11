import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from "@nestjs/common";
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto, ZodValidationPipe } from "nestjs-zod";
import { DataExportSchema, DeleteAccountRequestSchema, OtpRequestResultSchema, PrivacyResultSchema } from "@loop/contracts";
import { OtpRateLimitedException, OtpService } from "../auth/otp.service.js";
import { SessionService } from "../auth/session.service.js";
import { CurrentContractor } from "../me/current-contractor.js";
import { PrivacyService } from "./privacy.service.js";

class PrivacyResultDto extends createZodDto(PrivacyResultSchema) {}
class DataExportDto extends createZodDto(DataExportSchema) {}
class DeletionCodeResultDto extends createZodDto(OtpRequestResultSchema) {}
class DeleteAccountDto extends createZodDto(DeleteAccountRequestSchema) {}

/** State-setting actions, so repeating a request is harmless and no Idempotency-Key is required. */
@ApiTags("me")
@Controller("me")
export class PrivacyController {
  constructor(
    @Inject(PrivacyService) private readonly privacy: PrivacyService,
    @Inject(OtpService) private readonly otp: OtpService,
    @Inject(SessionService) private readonly sessions: SessionService,
  ) {}

  @Post("pause")
  @HttpCode(200)
  @ApiOperation({ operationId: "pauseProfile", summary: "Hide your profile from search without leaving LIVE" })
  @ApiOkResponse({ type: PrivacyResultDto })
  pause(@CurrentContractor() id: string): Promise<PrivacyResultDto> {
    return this.privacy.setPaused(id, true);
  }

  @Post("unpause")
  @HttpCode(200)
  @ApiOperation({ operationId: "unpauseProfile" })
  @ApiOkResponse({ type: PrivacyResultDto })
  unpause(@CurrentContractor() id: string): Promise<PrivacyResultDto> {
    return this.privacy.setPaused(id, false);
  }

  @Post("withdraw")
  @HttpCode(200)
  @ApiOperation({ operationId: "withdrawProfile", summary: "Take your profile off LIVE and withdraw visibility consent; your data is kept" })
  @ApiOkResponse({ type: PrivacyResultDto })
  withdraw(@CurrentContractor() id: string, @Req() req: { ip?: string }): Promise<PrivacyResultDto> {
    return this.privacy.withdraw(id, req.ip);
  }

  @Get("export")
  @ApiOperation({ operationId: "exportMyData" })
  @ApiOkResponse({ type: DataExportDto })
  export(@CurrentContractor() id: string): Promise<DataExportDto> {
    return this.privacy.export(id);
  }

  /** D16: emails a one-time code to the account's own address. The code is required by `delete-account`. */
  @Post("delete-account/code")
  @HttpCode(200)
  @ApiOperation({ operationId: "requestDeleteAccountCode", summary: "Email a one-time code needed to delete your account" })
  @ApiOkResponse({ type: DeletionCodeResultDto })
  async requestDeleteCode(
    @CurrentContractor() id: string,
    @Req() req: { ip?: string; sessionId?: string },
    @Res({ passthrough: true }) res: { setHeader(name: string, value: number): void },
  ): Promise<DeletionCodeResultDto> {
    const clientType = req.sessionId && (await this.sessions.clientTypeOf(req.sessionId)) === "MOBILE_APP" ? "MOBILE_APP" : "WEB";
    try {
      return await this.otp.requestAccountDeletionCode(id, clientType, req.ip);
    } catch (e) {
      if (e instanceof OtpRateLimitedException) res.setHeader("Retry-After", e.retryAfterSeconds);
      throw e;
    }
  }

  @Post("delete-account")
  @HttpCode(202)
  @ApiOperation({ operationId: "deleteMyAccount", summary: "Sign out everywhere and queue permanent erasure of your account; needs the emailed code" })
  @ApiBody({ type: DeleteAccountDto })
  @ApiOkResponse({ type: PrivacyResultDto })
  async deleteAccount(@CurrentContractor() id: string, @Body(new ZodValidationPipe(DeleteAccountDto)) body: DeleteAccountDto): Promise<PrivacyResultDto> {
    await this.otp.verifyAccountDeletionCode(id, body.code);
    return this.privacy.requestErasure(id);
  }
}
