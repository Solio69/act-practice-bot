import { HTTP_STATUS } from "../lib/http.ts";
import { isRecord, isString } from "../lib/validation.ts";
import { BOT_API_MESSAGE_NOT_MODIFIED_PREFIX } from "./constants.ts";

const { BAD_REQUEST } = HTTP_STATUS;

interface BotApiSuccess {
  ok: true;
  result?: unknown;
}

export function isBotApiSuccess(data: unknown): data is BotApiSuccess {
  if (!isRecord(data)) return false;
  const { ok } = data;
  return ok === true;
}

export function isBotApiMessageNotModified(data: unknown): boolean {
  if (!isRecord(data)) return false;
  const { ok, error_code: errorCode, description } = data;
  const isBadRequest = ok === false && errorCode === BAD_REQUEST;
  return isBadRequest && isString(description) &&
    description.startsWith(BOT_API_MESSAGE_NOT_MODIFIED_PREFIX);
}
