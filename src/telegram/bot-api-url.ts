import { BOT_API_BASE_URL, type BotApiMethod } from "./protocol.ts";

export const botApiUrl = (token: string, method: BotApiMethod) =>
  `${BOT_API_BASE_URL}${token}/${method}`;
