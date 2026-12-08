import { HTTP_STATUS } from "../../src/lib/http.ts";

import { cardPngMimeType, cardPngSamples } from "./card-png.ts";
import { menuReplies, resetReplies } from "./menu.ts";
import {
  favoriteCardCases,
  favoritePageCases,
  resetEntries,
  resetPromptMessageId,
} from "./telegram-webhook.ts";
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
const editCardKeyboardMethod = "editMessageReplyMarkup";
const editCardMediaMethod = "editMessageMedia";
const sendPhotoMethod = "sendPhoto";
const photoUrl = `${testBotApiUrl}${sendPhotoMethod}`;
const { initial } = cardPngSamples;
const { bytes, photo } = initial;
const photoFileName = "card.png";
const photoFieldName = "photo";
const photoFormFields = {
  chat_id: String(chatId),
  reply_markup: JSON.stringify(returnToMainMarkup),
};
const photoRejectionDescription = `Failed to send photo through ${photoUrl}`;

export const editRequest = {
  chatId,
  messageId: resetPromptMessageId,
  message,
  url: editMessageUrl,
  body,
  response: successfulResponse,
};

const [{ addEdit: favoriteEdit }] = favoriteCardCases;
const { messageId: favoriteMessageId } = favoriteEdit;
const keyboardEditBody = (
  { chatId, messageId, replyMarkup }: {
    chatId: number;
    messageId: number;
    replyMarkup: unknown;
  },
) => ({ chat_id: chatId, message_id: messageId, reply_markup: replyMarkup });
export const favoriteEditRequest = {
  ...favoriteEdit,
  url: `${testBotApiUrl}${editCardKeyboardMethod}`,
  body: keyboardEditBody(favoriteEdit),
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
    photo,
    replyMarkup: returnToMainMarkup,
  },
  url: photoUrl,
  formFields: photoFormFields,
  fieldNames: [photoFieldName, ...Object.keys(photoFormFields)].sort(),
  fileName: photoFileName,
  fileType: cardPngMimeType,
  fileBytes: bytes,
  response: successfulResponse,
};

const editPhotoFormFields = {
  ...photoFormFields,
  message_id: String(favoriteMessageId),
  media: JSON.stringify({ type: "photo", media: "attach://photo" }),
};
export const editPhotoRequest = {
  ...sendPhotoRequest,
  url: `${testBotApiUrl}${editCardMediaMethod}`,
  messageId: favoriteMessageId,
  formFields: editPhotoFormFields,
  fieldNames: [photoFieldName, ...Object.keys(editPhotoFormFields)].sort(),
};

const [{ activation: { edit: activationEdit } }] = favoritePageCases;
const { fileId } = activationEdit;
export const editCachedPhotoRequest = {
  ...activationEdit,
  url: editPhotoRequest.url,
  body: {
    ...keyboardEditBody(activationEdit),
    media: { type: "photo", media: fileId },
  },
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
export const unchangedFavoriteEditResponse = {
  ...unchangedEditResponse,
  method: editCardKeyboardMethod,
} as const;
export const unchangedPhotoEditResponse = {
  ...unchangedEditResponse,
  method: editCardMediaMethod,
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
