import { isRecord, isSafeInteger, isString } from "../lib/validation.ts";
import { COMMAND_SEPARATOR_PATTERN } from "./constants.ts";
import {
  CALLBACK_QUERY_UPDATE_TYPE,
  HELP_COMMAND,
  MESSAGE_UPDATE_TYPE,
  PRIVATE_CHAT_TYPE,
  RESET_COMMAND,
  START_COMMAND,
} from "./protocol.ts";

type TelegramMenuEvent = {
  type: typeof MESSAGE_UPDATE_TYPE;
  userId: number;
  command: typeof START_COMMAND | typeof HELP_COMMAND | typeof RESET_COMMAND;
} | {
  type: typeof CALLBACK_QUERY_UPDATE_TYPE;
  userId: number;
  queryId: string;
  action: string | undefined;
  messageId: number | undefined;
  messageText: string | undefined;
  photoAction: string | undefined;
  photoFileId: string | undefined;
};

function isPositiveTelegramId(id: unknown): id is number {
  return isSafeInteger(id) && id > 0;
}

function privateUserId(chat: unknown, from: unknown): number | undefined {
  if (!isRecord(chat) || !isRecord(from)) return;
  const { id: chatId, type } = chat;
  const { id: userId } = from;
  const isPrivateChat = type === PRIVATE_CHAT_TYPE;
  const isSameSender = isPositiveTelegramId(userId) && chatId === userId;
  if (isPrivateChat && isSameSender) return userId;
}

function readMessageEvent(
  message: Record<string, unknown>,
): TelegramMenuEvent | undefined {
  const { from, chat, text } = message;
  const userId = privateUserId(chat, from);
  if (userId === undefined || !isString(text)) return;
  const [command] = text.split(COMMAND_SEPARATOR_PATTERN, 1);
  const isMenuCommand = command === START_COMMAND || command === HELP_COMMAND ||
    command === RESET_COMMAND;
  if (isMenuCommand) return { type: MESSAGE_UPDATE_TYPE, userId, command };
}

function readPhotoAction(
  action: string | undefined,
  photo: unknown,
  markup: unknown,
): string | undefined {
  const isPhoto = Array.isArray(photo) && photo.length > 0;
  if (action === undefined || !isPhoto || !isRecord(markup)) return;
  const { inline_keyboard: keyboard } = markup;
  if (!Array.isArray(keyboard)) return;
  const buttons = keyboard.filter(Array.isArray).flat();
  const isMatchingAction = buttons.some((button) =>
    isRecord(button) && button.callback_data === action
  );
  if (isMatchingAction) return action;
}

function readPhotoFileId(photo: unknown): string | undefined {
  if (!Array.isArray(photo)) return;
  let largestWidth = 0;
  let largestFileId: string | undefined;
  for (const size of photo) {
    if (!isRecord(size)) continue;
    const { file_id: fileId, width } = size;
    const isLargerPhoto = isSafeInteger(width) && width > largestWidth;
    const isValidFileId = isString(fileId) && fileId.length > 0;
    if (!isLargerPhoto || !isValidFileId) continue;
    largestWidth = width;
    largestFileId = fileId;
  }
  return largestFileId;
}

export function readMenuEvent({
  message,
  callback_query: callback,
}: Record<string, unknown>): TelegramMenuEvent | undefined {
  if (isRecord(message)) return readMessageEvent(message);
  if (!isRecord(callback)) return;

  const { id: queryId, from, message: callbackMessage, data } = callback;
  const isQueryId = isString(queryId) && queryId.length > 0;
  if (!isQueryId || !isRecord(callbackMessage)) return;
  const { chat, message_id: rawMessageId, text, photo, reply_markup } =
    callbackMessage;
  const userId = privateUserId(chat, from);
  if (userId === undefined) return;

  const action = isString(data) ? data : undefined;
  const messageId = isPositiveTelegramId(rawMessageId)
    ? rawMessageId
    : undefined;
  const messageText = isString(text) ? text : undefined;
  return {
    type: CALLBACK_QUERY_UPDATE_TYPE,
    userId,
    queryId,
    action,
    messageId,
    messageText,
    photoAction: readPhotoAction(action, photo, reply_markup),
    photoFileId: readPhotoFileId(photo),
  };
}
