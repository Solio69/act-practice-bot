import {
  HTTP_METHOD,
  HTTP_STATUS,
  JSON_HEADERS,
  REJECT_REDIRECTS,
} from "../lib/http.ts";
import type { MenuMessage } from "../services/menu.ts";
import {
  isBotApiMessageNotModified,
  isBotApiSuccess,
} from "./bot-api-response.ts";
import { botApiUrl } from "./bot-api-url.ts";
import { BOT_API_ACTION_TIMEOUT_MS, TELEGRAM_COPY } from "./constants.ts";
import { BOT_API_METHOD, type BotApiMethod } from "./protocol.ts";

const { POST } = HTTP_METHOD;
const { BAD_REQUEST } = HTTP_STATUS;
const { ANSWER_CALLBACK_QUERY, EDIT_MESSAGE_TEXT, SEND_MESSAGE } =
  BOT_API_METHOD;
const { requestRejected } = TELEGRAM_COPY;

export async function callTelegramBotApi(
  token: string,
  method: BotApiMethod,
  payload: Record<string, unknown>,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<unknown> {
  const response = await request(botApiUrl(token, method), {
    method: POST,
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
    redirect: REJECT_REDIRECTS,
    signal,
  }).catch(() => undefined);
  if (!response) throw new Error(requestRejected);

  const { ok: isHttpSuccess, status } = response;
  const body: unknown = await response.json().catch(() => undefined);
  const isEditBadRequest = method === EDIT_MESSAGE_TEXT &&
    status === BAD_REQUEST;
  if (isEditBadRequest && isBotApiMessageNotModified(body)) return;

  const isAccepted = isHttpSuccess && isBotApiSuccess(body);
  if (!isAccepted) throw new Error(requestRejected);
  const { result } = body;
  return result;
}

export function createTelegramBotApi(token: string) {
  const request = (method: BotApiMethod, payload: Record<string, unknown>) =>
    callTelegramBotApi(
      token,
      method,
      payload,
      AbortSignal.timeout(BOT_API_ACTION_TIMEOUT_MS),
    );

  return {
    async sendMessage(
      chatId: number,
      { text, entities, replyMarkup }: MenuMessage,
    ) {
      await request(SEND_MESSAGE, {
        chat_id: chatId,
        text,
        entities,
        reply_markup: replyMarkup,
      });
    },
    async editMessage(
      chatId: number,
      messageId: number,
      { text, replyMarkup }: MenuMessage,
    ) {
      await request(EDIT_MESSAGE_TEXT, {
        chat_id: chatId,
        message_id: messageId,
        text,
        reply_markup: replyMarkup,
      });
    },
    async answerCallback(queryId: string, text?: string) {
      await request(ANSWER_CALLBACK_QUERY, {
        callback_query_id: queryId,
        text,
      });
    },
  };
}
