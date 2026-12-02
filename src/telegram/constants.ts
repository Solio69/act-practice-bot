import { START_COMMAND } from "./protocol.ts";

export const EMPTY_STRING = "";
export const START_COMMAND_PATTERN = new RegExp(
  String.raw`^${START_COMMAND}(?:\s|$)`,
);
export const SEND_MESSAGE_TIMEOUT_MS = 5_000;

export const TELEGRAM_COPY = {
  technicalReply: "ACT DEV подключён. PostgreSQL отвечает.",
  messageRejected: "Telegram Bot API rejected the message",
  missingEnvironmentVariable: (name: string) =>
    `Missing environment variable ${name}`,
} as const;
