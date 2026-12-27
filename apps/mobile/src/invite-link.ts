import type { SourceTag } from "@loop/domain";

/** Issue #41: each way of sharing adds its own tag, as on the website. String-built: React Native's URL cannot set parameters. */
export const taggedLink = (url: string, tag: SourceTag): string => `${url}${url.includes("?") ? "&" : "?"}s=${tag}`;
