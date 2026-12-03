import { HTTP_METHOD, JSON_HEADERS, REJECT_REDIRECTS } from "../lib/http.ts";
import type { MenuMessage } from "../services/menu.ts";
import { isBotApiSuccess } from "./bot-api-response.ts";
import { botApiUrl } from "./bot-api-url.ts";
import { BOT_API_ACTION_TIMEOUT_MS, TELEGRAM_COPY } from "./constants.ts";
import { BOT_API_METHOD, type BotApiMethod } from "./protocol.ts";

const { POST } = HTTP_METHOD;
const { ANSWER_CALLBACK_QUERY, SEND_MESSAGE } = BOT_API_METHOD;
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
  });
  const { ok: isHttpSuccess } = response;
  const body: unknown = await response.json();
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
    async sendMessage(chatId: number, { text, replyMarkup }: MenuMessage) {
      await request(SEND_MESSAGE, {
        chat_id: chatId,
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
