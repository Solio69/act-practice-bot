import {
  HTTP_METHOD,
  HTTP_STATUS,
  JSON_HEADERS,
  REJECT_REDIRECTS,
} from "../lib/http.ts";
import type { CardPhoto, MenuMessage } from "../services/menu.ts";
import {
  isBotApiMessageNotModified,
  isBotApiSuccess,
} from "./bot-api-response.ts";
import { botApiUrl } from "./bot-api-url.ts";
import { BOT_API_ACTION_TIMEOUT_MS, TELEGRAM_COPY } from "./constants.ts";
import {
  BOT_API_CARD_PHOTO_NAME,
  BOT_API_METHOD,
  BOT_API_PHOTO_FIELD,
  BOT_API_PHOTO_MEDIA,
  type BotApiMethod,
} from "./protocol.ts";

const { POST } = HTTP_METHOD;
const { BAD_REQUEST } = HTTP_STATUS;
const {
  ANSWER_CALLBACK_QUERY,
  EDIT_MESSAGE_MEDIA,
  EDIT_MESSAGE_REPLY_MARKUP,
  EDIT_MESSAGE_TEXT,
  SEND_MESSAGE,
  SEND_PHOTO,
} = BOT_API_METHOD;
const { CHAT_ID, MEDIA, MESSAGE_ID, PHOTO, REPLY_MARKUP } = BOT_API_PHOTO_FIELD;
const { requestRejected } = TELEGRAM_COPY;

type BotApiPayload = Record<string, unknown> | FormData;

function cardPhotoForm(chatId: number, { photo, replyMarkup }: CardPhoto) {
  const form = new FormData();
  form.set(CHAT_ID, String(chatId));
  form.set(PHOTO, photo, BOT_API_CARD_PHOTO_NAME);
  form.set(REPLY_MARKUP, JSON.stringify(replyMarkup));
  return form;
}

export async function callTelegramBotApi(
  token: string,
  method: BotApiMethod,
  payload: BotApiPayload,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<unknown> {
  const bodyOptions = payload instanceof FormData
    ? { body: payload }
    : { headers: JSON_HEADERS, body: JSON.stringify(payload) };
  const response = await request(botApiUrl(token, method), {
    method: POST,
    ...bodyOptions,
    redirect: REJECT_REDIRECTS,
    signal,
  }).catch(() => undefined);
  if (!response) throw new Error(requestRejected);

  const { ok: isHttpSuccess, status } = response;
  const body: unknown = await response.json().catch(() => undefined);
  const isEdit = method === EDIT_MESSAGE_TEXT ||
    method === EDIT_MESSAGE_REPLY_MARKUP || method === EDIT_MESSAGE_MEDIA;
  const isEditBadRequest = isEdit && status === BAD_REQUEST;
  if (isEditBadRequest && isBotApiMessageNotModified(body)) return;

  const isAccepted = isHttpSuccess && isBotApiSuccess(body);
  if (!isAccepted) throw new Error(requestRejected);
  const { result } = body;
  return result;
}

export function createTelegramBotApi(token: string) {
  const request = (method: BotApiMethod, payload: BotApiPayload) =>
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
    async sendCardPhoto(
      chatId: number,
      card: CardPhoto,
    ) {
      const form = cardPhotoForm(chatId, card);
      await request(SEND_PHOTO, form);
    },
    async editCardPhoto(chatId: number, messageId: number, card: CardPhoto) {
      const form = cardPhotoForm(chatId, card);
      form.set(MESSAGE_ID, String(messageId));
      form.set(MEDIA, JSON.stringify(BOT_API_PHOTO_MEDIA));
      await request(EDIT_MESSAGE_MEDIA, form);
    },
    async editCachedCardPhoto(
      chatId: number,
      messageId: number,
      fileId: string,
      replyMarkup: CardPhoto["replyMarkup"],
    ) {
      await request(EDIT_MESSAGE_MEDIA, {
        chat_id: chatId,
        message_id: messageId,
        media: { ...BOT_API_PHOTO_MEDIA, media: fileId },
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
    async editCardKeyboard(
      chatId: number,
      messageId: number,
      replyMarkup: CardPhoto["replyMarkup"],
    ) {
      await request(EDIT_MESSAGE_REPLY_MARKUP, {
        chat_id: chatId,
        message_id: messageId,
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
