import { Module } from "@nestjs/common";
import { FOUNDING_CHECK } from "../../common/founding-check.js";
import { AuditService } from "../../common/audit.service.js";
import { FoundingController } from "./founding.controller.js";
import { FoundingService } from "./founding.service.js";

@Module({ controllers: [FoundingController], providers: [FoundingService, { provide: FOUNDING_CHECK, useExisting: FoundingService }, AuditService], exports: [FoundingService, FOUNDING_CHECK] })
export class FoundingModule {}
