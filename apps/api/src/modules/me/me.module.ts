import { Module } from "@nestjs/common";
import { AuditService } from "../../common/audit.service.js";
import { ConsentModule } from "../consent/consent.module.js";
import { FoundingModule } from "../founding/founding.module.js";
import { ReferralsModule } from "../referrals/referrals.module.js";
import { MessagingModule } from "../messaging/messaging.module.js";
import { ConfirmLinkController } from "./confirm-link.controller.js";
import { DetailsService } from "./details.service.js";
import { DeviceService } from "./device.service.js";
import { GoLiveService } from "./go-live.service.js";
import { JoinProfileService } from "./join-profile.service.js";
import { ProfileService } from "./profile.service.js";
import { MeController } from "./me.controller.js";
import { MeService } from "./me.service.js";
import { PendingGoLiveService } from "./pending-go-live.service.js";
import { PhotoService } from "./photo.service.js";
import { PreferencesService } from "./preferences.service.js";

@Module({
  imports: [ConsentModule, FoundingModule, MessagingModule, ReferralsModule],
  controllers: [MeController, ConfirmLinkController],
  providers: [MeService, PreferencesService, GoLiveService, ProfileService, DetailsService, JoinProfileService, PhotoService, DeviceService, PendingGoLiveService, AuditService],
  exports: [MeService],
})
export class MeModule {}
