import { createMenuStartRegistration } from "../../../src/lib/supabase/admin.ts";
import { SUPABASE_ENV } from "../../../src/lib/supabase/constants.ts";
import { createTelegramBotApi } from "../../../src/telegram/api.ts";
import { TELEGRAM_COPY } from "../../../src/telegram/constants.ts";
import { TELEGRAM_ENV } from "../../../src/telegram/protocol.ts";
import { parseTelegramOwnerId } from "../../../src/telegram/updates.ts";
import { createWebhookHandler } from "../../../src/telegram/webhook.ts";

const { URL, SERVICE_ROLE_KEY } = SUPABASE_ENV;
const { BOT_TOKEN, OWNER_ID, WEBHOOK_SECRET } = TELEGRAM_ENV;
const { missingEnvironmentVariable } = TELEGRAM_COPY;

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(missingEnvironmentVariable(name));
  return value;
}

const { sendMessage, answerCallback } = createTelegramBotApi(
  requiredEnv(BOT_TOKEN),
);

Deno.serve(createWebhookHandler({
  secret: requiredEnv(WEBHOOK_SECRET),
  ownerId: parseTelegramOwnerId(Deno.env.get(OWNER_ID)),
  registerStart: createMenuStartRegistration(
    requiredEnv(URL),
    requiredEnv(SERVICE_ROLE_KEY),
  ),
  sendMessage,
  answerCallback,
}));
