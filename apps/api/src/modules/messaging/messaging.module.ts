import { Module } from "@nestjs/common";
import { AuditService } from "../../common/audit.service.js";
import { REMINDER_REFRESH } from "../../common/reminder-refresh.js";
import { loadEnv } from "../../config/index.js";
import { EMAIL_SENDER, type EmailSender } from "../auth/email-sender.js";
import { ConsentModule } from "../consent/consent.module.js";
import { MESSAGE_CHANNELS } from "./channel.js";
import { createChannels } from "./channels.js";
import { CampaignSendService } from "./campaign-send.service.js";
import { ConfirmLinkService, MESSAGING_SETTINGS, type MessagingSettings } from "./confirm-link.service.js";
import { DeliveryService } from "./delivery.service.js";
import { InboxController } from "./inbox.controller.js";
import { InboxService } from "./inbox.service.js";
import { RemindersService } from "./reminders.service.js";
import { UNSUBSCRIBE_SETTINGS, type UnsubscribeSettings } from "./unsubscribe-link.js";
import { UnsubscribeController } from "./unsubscribe.controller.js";
import { WebhookController } from "./webhook.controller.js";
import { WebhookService } from "./webhook.service.js";

@Module({
  imports: [ConsentModule],
  controllers: [InboxController, UnsubscribeController, WebhookController],
  providers: [
    {
      provide: MESSAGING_SETTINGS,
      useFactory: (): MessagingSettings => {
        const env = loadEnv();
        return { baseUrl: env.APP_BASE_URL, confirmLinkTtlHours: env.CONFIRM_LINK_TTL_HOURS };
      },
    },
    {
      provide: UNSUBSCRIBE_SETTINGS,
      useFactory: (): UnsubscribeSettings => {
        const env = loadEnv();
        return { baseUrl: env.APP_BASE_URL, secret: env.SESSION_SECRET };
      },
    },
    // EMAIL_SENDER comes from the global AuthModule.
    { provide: MESSAGE_CHANNELS, inject: [EMAIL_SENDER], useFactory: (sender: EmailSender) => createChannels(sender, loadEnv()) },
    { provide: REMINDER_REFRESH, useExisting: RemindersService },
    AuditService,
    CampaignSendService,
    ConfirmLinkService,
    DeliveryService,
    InboxService,
    RemindersService,
    WebhookService,
  ],
  exports: [CampaignSendService, ConfirmLinkService, InboxService, RemindersService, REMINDER_REFRESH],
})
export class MessagingModule {}
