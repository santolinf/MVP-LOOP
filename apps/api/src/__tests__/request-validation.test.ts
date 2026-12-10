import "reflect-metadata";
import { Module, type Type } from "@nestjs/common";
import { MODULE_METADATA } from "@nestjs/common/constants.js";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ZodValidationPipe } from "nestjs-zod";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AppModule } from "../app.module.js";
import { ProblemFilter } from "../common/problem.filter.js";
import { AuthController } from "../modules/auth/auth.controller.js";
import { OtpService } from "../modules/auth/otp.service.js";

// Vitest, like `tsx`, emits no `design:paramtypes`, so validation must not depend on the parameter's TypeScript type.

// Nest's RouteParamtypes: the numbers it stores for @Body() and @Query().
const BODY = 3;
const QUERY = 4;
// The provider webhooks verify a signature and read their own payloads; their bodies are deliberately untyped.
const UNVALIDATED = new Set(["WebhookController.email", "WebhookController.postmark"]);

type RouteArg = { data?: unknown; pipes: unknown[] };

function controllersOf(module: Type, seen = new Set<unknown>()): Type[] {
  if (seen.has(module)) return [];
  seen.add(module);
  const own = (Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, module) ?? []) as Type[];
  const imports = (Reflect.getMetadata(MODULE_METADATA.IMPORTS, module) ?? []) as (Type | { module: Type })[];
  return [...own, ...imports.flatMap((i) => controllersOf("module" in i ? i.module : i, seen))];
}

describe("request validation", () => {
  it("names a schema on every whole body and query parameter", () => {
    const controllers = [...new Set(controllersOf(AppModule))];
    const missing: string[] = [];
    let checked = 0;
    for (const controller of controllers) {
      for (const method of Object.getOwnPropertyNames(controller.prototype)) {
        const args = (Reflect.getMetadata("__routeArguments__", controller, method) ?? {}) as Record<string, RouteArg>;
        for (const [key, arg] of Object.entries(args)) {
          const type = Number(key.split(":")[0]);
          // A keyed parameter such as @Query("disposition") is a single string the handler checks itself.
          if ((type !== BODY && type !== QUERY) || arg.data) continue;
          const name = `${controller.name}.${method}`;
          if (UNVALIDATED.has(name)) continue;
          checked++;
          if (!arg.pipes.some((p) => p instanceof ZodValidationPipe)) missing.push(name);
        }
      }
    }
    expect(missing).toEqual([]);
    expect(checked).toBeGreaterThan(40);
  });

  describe("over HTTP", () => {
    const request = vi.fn(async () => ({ accepted: true }));
    let app: NestExpressApplication;
    let url: string;

    beforeAll(async () => {
      // The real controller, with its services stubbed: validation happens before any of them is called.
      const stubs = (Reflect.getMetadata("self:paramtypes", AuthController) as { param: Type }[]).map(({ param }) => ({
        provide: param,
        useValue: param === OtpService ? { request } : {},
      }));
      @Module({ controllers: [AuthController], providers: stubs })
      class AuthOnlyModule {}
      app = await NestFactory.create<NestExpressApplication>(AuthOnlyModule, { logger: false });
      app.useGlobalFilters(new ProblemFilter());
      await app.listen(0, "127.0.0.1");
      url = `${await app.getUrl()}/auth/otp/request`;
    });

    afterAll(async () => {
      await app.close();
    });

    const post = (body: unknown) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

    it.each([
      ["an empty body", {}],
      ["a bad email", { email: "not-an-email", purpose: "SIGN_IN", clientType: "WEB" }],
      ["an unknown client type", { email: "x@example.com", purpose: "SIGN_IN", clientType: "NONSENSE" }],
      ["an unexpected field", { email: "x@example.com", purpose: "SIGN_IN", clientType: "WEB", extra: true }],
    ])("rejects %s with 400", async (_name, body) => {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(request).not.toHaveBeenCalled();
    });
  });
});
