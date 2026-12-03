import { HTTP_STATUS } from "../../src/lib/http.ts";
import { menuReplies, resetReplies } from "./menu.ts";
import { resetEntries, resetPromptMessageId } from "./telegram-webhook.ts";
import { expectedBotApiMethod, testBotApiUrl } from "./telegram.ts";

const { BAD_REQUEST, NOT_FOUND, OK } = HTTP_STATUS;
const { EDIT_MESSAGE_TEXT, SEND_MESSAGE } = expectedBotApiMethod;
const { test } = resetEntries;
const { userId: chatId } = test;
const { confirmed: message } = resetReplies;
const { text, replyMarkup } = message;
const { testHelpMenu } = menuReplies;
const { text: helpText, replyMarkup: returnToMainMarkup, entities } =
  testHelpMenu;
const editMessageUrl = `${testBotApiUrl}${EDIT_MESSAGE_TEXT}`;
const body = {
  chat_id: chatId,
  message_id: resetPromptMessageId,
  text,
  reply_markup: replyMarkup,
};
const notModifiedDescription =
  "Bad Request: message is not modified: specified new message content and reply markup are exactly the same";
const missingMessageDescription = "Bad Request: message to edit not found";
const rejectedMessage = "Telegram Bot API rejected the request";
const fetchFailure = `Failed to fetch ${editMessageUrl}`;
const notModified = {
  ok: false,
  error_code: BAD_REQUEST,
  description: notModifiedDescription,
};
const successfulResponse = { ok: true };
const sendPhotoMethod = "sendPhoto";
const photoUrl = `${testBotApiUrl}${sendPhotoMethod}`;
const photoPng = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
const photoMimeType = "image/png";
const photoFileName = "card.png";
const photoCaption = "Сделай паузу";
const showAboveMedia = "true";
const photoRejectionDescription = `Failed to send photo through ${photoUrl}`;

export const editRequest = {
  chatId,
  messageId: resetPromptMessageId,
  message,
  url: editMessageUrl,
  body,
  response: successfulResponse,
};

export const sendHelpRequest = {
  chatId,
  message: testHelpMenu,
  url: `${testBotApiUrl}${SEND_MESSAGE}`,
  body: {
    chat_id: chatId,
    text: helpText,
    reply_markup: returnToMainMarkup,
    entities,
  },
  response: successfulResponse,
};

export const sendPhotoRequest = {
  chatId,
  message: {
    photo: new Blob([photoPng], { type: photoMimeType }),
    caption: photoCaption,
    replyMarkup: returnToMainMarkup,
  },
  url: photoUrl,
  formFields: {
    chat_id: String(chatId),
    caption: photoCaption,
    reply_markup: JSON.stringify(returnToMainMarkup),
    show_caption_above_media: showAboveMedia,
  },
  fileName: photoFileName,
  fileType: photoMimeType,
  fileBytes: photoPng,
  response: successfulResponse,
};

export const sendPhotoRejection = {
  message: rejectedMessage,
  status: BAD_REQUEST,
  response: { ...notModified, description: photoRejectionDescription },
};

export const unchangedEditResponse = {
  method: EDIT_MESSAGE_TEXT,
  status: BAD_REQUEST,
  body: notModified,
} as const;

export const editRejections = {
  message: rejectedMessage,
  cases: [
    { ...unchangedEditResponse, method: SEND_MESSAGE },
    { ...unchangedEditResponse, status: OK },
    { ...unchangedEditResponse, status: NOT_FOUND },
    {
      ...unchangedEditResponse,
      body: { ...notModified, error_code: NOT_FOUND },
    },
    {
      ...unchangedEditResponse,
      body: { ...notModified, ok: true },
    },
    {
      ...unchangedEditResponse,
      body: { ...notModified, description: missingMessageDescription },
    },
  ],
} as const;

export const unreadableEditResponses = {
  status: BAD_REQUEST,
  message: rejectedMessage,
  fetchFailure,
};
