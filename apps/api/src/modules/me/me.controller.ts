import { Body, Controller, Delete, Get, Headers, HttpCode, Inject, Post, Put, Req } from "@nestjs/common";
import { ApiBody, ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto, ZodValidationPipe } from "nestjs-zod";
import {
  ConfirmAvailabilityRequestSchema,
  ConsentListSchema,
  GoLiveResultSchema,
  JoinProfileSchema,
  ManualProfileSchema,
  MeSchema,
  NameSchema,
  NotificationSettingsSchema,
  PhotoCompleteRequestSchema,
  RegisterDeviceResultSchema,
  RegisterDeviceSchema,
  PhotoPresignRequestSchema,
  PhotoPresignResponseSchema,
  PhotoSchema,
  PreferencesSchema,
  ProfileDetailsSchema,
  ReviewSchema,
  UpdateNameRequestSchema,
  UpdateConsentsRequestSchema,
  UpdatePreferencesRequestSchema,
} from "@loop/contracts";
import { SessionService } from "../auth/session.service.js";
import { ConsentService } from "../consent/consent.service.js";
import { CurrentContractor } from "./current-contractor.js";
import { DetailsService } from "./details.service.js";
import { DeviceService } from "./device.service.js";
import { GoLiveService } from "./go-live.service.js";
import { JoinProfileService } from "./join-profile.service.js";
import { ProfileService } from "./profile.service.js";
import { MeService } from "./me.service.js";
import { PhotoService } from "./photo.service.js";
import { PreferencesService } from "./preferences.service.js";

class ConfirmAvailabilityDto extends createZodDto(ConfirmAvailabilityRequestSchema) {}
class MeDto extends createZodDto(MeSchema) {}
class PreferencesDto extends createZodDto(PreferencesSchema) {}
class UpdatePreferencesDto extends createZodDto(UpdatePreferencesRequestSchema) {}
class ConsentListDto extends createZodDto(ConsentListSchema) {}
class UpdateConsentsDto extends createZodDto(UpdateConsentsRequestSchema) {}
class ManualProfileDto extends createZodDto(ManualProfileSchema) {}
class ReviewDto extends createZodDto(ReviewSchema) {}
class ProfileDetailsDto extends createZodDto(ProfileDetailsSchema) {}
class UpdateNameDto extends createZodDto(UpdateNameRequestSchema) {}
class JoinProfileDto extends createZodDto(JoinProfileSchema) {}
class NameDto extends createZodDto(NameSchema) {}
class GoLiveResultDto extends createZodDto(GoLiveResultSchema) {}
class PhotoDto extends createZodDto(PhotoSchema) {}
class PhotoPresignRequestDto extends createZodDto(PhotoPresignRequestSchema) {}
class PhotoPresignResponseDto extends createZodDto(PhotoPresignResponseSchema) {}
class PhotoCompleteRequestDto extends createZodDto(PhotoCompleteRequestSchema) {}
class NotificationSettingsDto extends createZodDto(NotificationSettingsSchema) {}
class RegisterDeviceDto extends createZodDto(RegisterDeviceSchema) {}
class RegisterDeviceResultDto extends createZodDto(RegisterDeviceResultSchema) {}

@ApiTags("me")
@Controller("me")
export class MeController {
  // Explicit @Inject: the dev runner (tsx/esbuild) does not emit design:paramtypes metadata.
  constructor(
    @Inject(MeService) private readonly me: MeService,
    @Inject(PreferencesService) private readonly preferences: PreferencesService,
    @Inject(ConsentService) private readonly consents: ConsentService,
    @Inject(GoLiveService) private readonly goLive: GoLiveService,
    @Inject(ProfileService) private readonly profile: ProfileService,
    @Inject(DetailsService) private readonly details: DetailsService,
    @Inject(JoinProfileService) private readonly joinProfile: JoinProfileService,
    @Inject(PhotoService) private readonly photo: PhotoService,
    @Inject(DeviceService) private readonly devices: DeviceService,
    @Inject(SessionService) private readonly sessions: SessionService,
  ) {}

  /** The server records where a change came from by looking at the session; clients never choose it. */
  private async sourceOf(sessionId: string | undefined): Promise<"APP" | "WEB"> {
    return sessionId && (await this.sessions.clientTypeOf(sessionId)) === "MOBILE_APP" ? "APP" : "WEB";
  }

  @Get()
  @ApiOperation({ operationId: "getMe" })
  @ApiOkResponse({ type: MeDto })
  get(@CurrentContractor() id: string): Promise<MeDto> {
    return this.me.get(id);
  }

  @Post("availability/confirm")
  @HttpCode(200)
  @ApiOperation({ operationId: "confirmAvailability" })
  @ApiBody({ type: ConfirmAvailabilityDto })
  @ApiOkResponse({ type: MeDto })
  @ApiHeader({ name: "Idempotency-Key", required: true })
  // TODO(spec): IdempotencyInterceptor is still a pass-through; replay protection lands with it.
  async confirm(
    @CurrentContractor() id: string,
    @Body(new ZodValidationPipe(ConfirmAvailabilityDto)) body: ConfirmAvailabilityDto,
    @Headers("idempotency-key") _key: string,
    @Req() req: { sessionId?: string },
  ): Promise<MeDto> {
    return this.me.confirmAvailability(id, body, new Date(), await this.sourceOf(req.sessionId));
  }

  @Get("notification-settings")
  @ApiOperation({ operationId: "getNotificationSettings", summary: "Whether reminders may also be sent as push notifications" })
  @ApiOkResponse({ type: NotificationSettingsDto })
  notificationSettings(@CurrentContractor() id: string): Promise<NotificationSettingsDto> {
    return this.devices.notificationSettings(id);
  }

  @Put("notification-settings")
  @ApiOperation({ operationId: "updateNotificationSettings" })
  @ApiBody({ type: NotificationSettingsDto })
  @ApiOkResponse({ type: NotificationSettingsDto })
  updateNotificationSettings(
    @CurrentContractor() id: string,
    @Body(new ZodValidationPipe(NotificationSettingsDto)) body: NotificationSettingsDto,
  ): Promise<NotificationSettingsDto> {
    return this.devices.updateNotificationSettings(id, body);
  }

  /** App sessions only. Replaces the device record for the caller's session; repeating a request is harmless. */
  @Put("device")
  @ApiOperation({ operationId: "registerDevice", summary: "Register or update the app install behind this session" })
  @ApiBody({ type: RegisterDeviceDto })
  @ApiHeader({ name: "x-device-id", required: true })
  @ApiOkResponse({ type: RegisterDeviceResultDto })
  registerDevice(
    @CurrentContractor() id: string,
    @Body(new ZodValidationPipe(RegisterDeviceDto)) body: RegisterDeviceDto,
    @Req() req: { sessionId?: string },
    @Headers("x-device-id") installId: string | undefined,
  ): Promise<RegisterDeviceResultDto> {
    return this.devices.register(id, req.sessionId, installId, body);
  }

  @Get("preferences")
  @ApiOperation({ operationId: "getPreferences" })
  @ApiOkResponse({ type: PreferencesDto })
  getPreferences(@CurrentContractor() id: string): Promise<PreferencesDto> {
    return this.preferences.get(id);
  }

  /** Replaces the whole preference set; naturally idempotent, so no Idempotency-Key is required. */
  @Put("preferences")
  @ApiOperation({ operationId: "updatePreferences" })
  @ApiBody({ type: UpdatePreferencesDto })
  @ApiOkResponse({ type: PreferencesDto })
  updatePreferences(@CurrentContractor() id: string, @Body(new ZodValidationPipe(UpdatePreferencesDto)) body: UpdatePreferencesDto): Promise<PreferencesDto> {
    return this.preferences.replace(id, body);
  }

  @Get("consents")
  @ApiOperation({ operationId: "getConsents", summary: "Current consent choices with the wording to show" })
  @ApiOkResponse({ type: ConsentListDto })
  getConsents(@CurrentContractor() id: string): Promise<ConsentListDto> {
    return this.consents.list(id);
  }

  /** Grants and withdrawals are state-setting, so repeating a request is harmless and no Idempotency-Key is required. */
  @Put("consents")
  @ApiOperation({ operationId: "updateConsents", summary: "Grant or withdraw consents (nothing is ever granted by default)" })
  @ApiBody({ type: UpdateConsentsDto })
  @ApiOkResponse({ type: ConsentListDto })
  async updateConsents(
    @CurrentContractor() id: string,
    @Body(new ZodValidationPipe(UpdateConsentsDto)) body: UpdateConsentsDto,
    @Req() req: { ip?: string; sessionId?: string },
  ): Promise<ConsentListDto> {
    return this.consents.update(id, body, req.ip, new Date(), await this.sourceOf(req.sessionId));
  }

  @Get("profile/manual")
  @ApiOperation({ operationId: "getManualProfile", summary: "Headline and skills the contractor typed themselves" })
  @ApiOkResponse({ type: ManualProfileDto })
  getManualProfile(@CurrentContractor() id: string): Promise<ManualProfileDto> {
    return this.profile.get(id);
  }

  /** Replaces the whole typed set; naturally idempotent, so no Idempotency-Key is required. */
  @Put("profile/manual")
  @ApiOperation({ operationId: "updateManualProfile" })
  @ApiBody({ type: ManualProfileDto })
  @ApiOkResponse({ type: ManualProfileDto })
  updateManualProfile(@CurrentContractor() id: string, @Body(new ZodValidationPipe(ManualProfileDto)) body: ManualProfileDto): Promise<ManualProfileDto> {
    return this.profile.replace(id, body);
  }

  @Get("profile/details")
  @ApiOperation({ operationId: "getProfileDetails", summary: "Security clearance, IR35 status and work pattern" })
  @ApiOkResponse({ type: ProfileDetailsDto })
  getProfileDetails(@CurrentContractor() id: string): Promise<ProfileDetailsDto> {
    return this.details.get(id);
  }

  /** Replaces the whole set; naturally idempotent, so no Idempotency-Key is required. */
  @Put("profile/details")
  @ApiOperation({ operationId: "updateProfileDetails" })
  @ApiBody({ type: ProfileDetailsDto })
  @ApiOkResponse({ type: ProfileDetailsDto })
  updateProfileDetails(@CurrentContractor() id: string, @Body(new ZodValidationPipe(ProfileDetailsDto)) body: ProfileDetailsDto): Promise<ProfileDetailsDto> {
    return this.details.replace(id, body);
  }

  @Get("profile/join")
  @ApiOperation({ operationId: "getJoinProfile", summary: "Profile review and contract preference answers from registration" })
  @ApiOkResponse({ type: JoinProfileDto })
  getJoinProfile(@CurrentContractor() id: string): Promise<JoinProfileDto> {
    return this.joinProfile.get(id);
  }

  /** Replaces the whole set; naturally idempotent, so no Idempotency-Key is required. */
  @Put("profile/join")
  @ApiOperation({ operationId: "updateJoinProfile" })
  @ApiBody({ type: JoinProfileDto })
  @ApiOkResponse({ type: JoinProfileDto })
  updateJoinProfile(@CurrentContractor() id: string, @Body(new ZodValidationPipe(JoinProfileDto)) body: JoinProfileDto): Promise<JoinProfileDto> {
    return this.joinProfile.replace(id, body);
  }

  @Put("name")
  @ApiOperation({ operationId: "updateName" })
  @ApiBody({ type: UpdateNameDto })
  @ApiOkResponse({ type: NameDto })
  updateName(@CurrentContractor() id: string, @Body(new ZodValidationPipe(UpdateNameDto)) body: UpdateNameDto): Promise<NameDto> {
    return this.details.updateName(id, body);
  }

  @Get("photo")
  @ApiOperation({ operationId: "getMyPhoto", summary: "Your profile photograph as a short-lived URL, or null" })
  @ApiOkResponse({ type: PhotoDto })
  getPhoto(@CurrentContractor() id: string): Promise<PhotoDto> {
    return this.photo.get(id);
  }

  @Post("photo/presign")
  @HttpCode(200)
  @ApiOperation({ operationId: "presignMyPhoto", summary: "Presigned URL to upload a JPG, PNG or WebP (max 3 MB) straight to storage" })
  @ApiBody({ type: PhotoPresignRequestDto })
  @ApiOkResponse({ type: PhotoPresignResponseDto })
  presignPhoto(@CurrentContractor() id: string, @Body(new ZodValidationPipe(PhotoPresignRequestDto)) body: PhotoPresignRequestDto): Promise<PhotoPresignResponseDto> {
    return this.photo.presign(id, body);
  }

  @Post("photo/complete")
  @HttpCode(200)
  @ApiOperation({ operationId: "completeMyPhoto", summary: "Verify, scan and attach the uploaded photograph" })
  @ApiBody({ type: PhotoCompleteRequestDto })
  @ApiOkResponse({ type: PhotoDto })
  completePhoto(@CurrentContractor() id: string, @Body(new ZodValidationPipe(PhotoCompleteRequestDto)) body: PhotoCompleteRequestDto): Promise<PhotoDto> {
    return this.photo.complete(id, body);
  }

  @Delete("photo")
  @ApiOperation({ operationId: "deleteMyPhoto" })
  @ApiOkResponse({ type: PhotoDto })
  deletePhoto(@CurrentContractor() id: string): Promise<PhotoDto> {
    return this.photo.remove(id);
  }

  @Get("review")
  @ApiOperation({ operationId: "getReview", summary: "Exactly what will be visible once LIVE, plus go-live readiness" })
  @ApiOkResponse({ type: ReviewDto })
  getReview(@CurrentContractor() id: string): Promise<ReviewDto> {
    return this.goLive.review(id);
  }

  /** Sets live only when the domain's go-live rule passes; repeating it once LIVE is a no-op. */
  @Post("go-live")
  @HttpCode(200)
  @ApiOperation({ operationId: "goLive", summary: "Go LIVE (422 with the blockers if requirements are not met)" })
  @ApiOkResponse({ type: GoLiveResultDto })
  postGoLive(@CurrentContractor() id: string): Promise<GoLiveResultDto> {
    return this.goLive.goLive(id);
  }
}
