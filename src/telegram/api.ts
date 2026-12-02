import { HTTP_METHOD, JSON_HEADERS, REJECT_REDIRECTS } from "../lib/http.ts";
import { isBotApiSuccess } from "./bot-api-response.ts";
import { botApiUrl } from "./bot-api-url.ts";
import { SEND_MESSAGE_TIMEOUT_MS, TELEGRAM_COPY } from "./constants.ts";
import { BOT_API_METHOD } from "./protocol.ts";

const { POST } = HTTP_METHOD;
const { SEND_MESSAGE } = BOT_API_METHOD;
const { messageRejected } = TELEGRAM_COPY;

export function createSendMessage(token: string) {
  const endpoint = botApiUrl(token, SEND_MESSAGE);

  return async (chatId: number, text: string): Promise<void> => {
    const response = await fetch(endpoint, {
      method: POST,
      headers: JSON_HEADERS,
      body: JSON.stringify({ chat_id: chatId, text }),
      redirect: REJECT_REDIRECTS,
      signal: AbortSignal.timeout(SEND_MESSAGE_TIMEOUT_MS),
    });
    const { ok: isHttpSuccess } = response;
    const body: unknown = await response.json();
    const isMessageAccepted = isHttpSuccess && isBotApiSuccess(body);
    if (!isMessageAccepted) throw new Error(messageRejected);
  };
}
