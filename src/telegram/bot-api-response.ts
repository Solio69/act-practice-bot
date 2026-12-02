import { isRecord } from "../lib/validation.ts";

interface BotApiSuccess {
  ok: true;
  result?: unknown;
}

export function isBotApiSuccess(data: unknown): data is BotApiSuccess {
  if (!isRecord(data)) return false;
  const { ok } = data;
  return ok === true;
}
