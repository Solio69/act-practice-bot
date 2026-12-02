import { createDatabaseHealthcheck } from "../../../src/lib/supabase/admin.ts";
import { SUPABASE_ENV } from "../../../src/lib/supabase/constants.ts";
import { createSendMessage } from "../../../src/telegram/api.ts";
import { TELEGRAM_COPY } from "../../../src/telegram/constants.ts";
import { TELEGRAM_ENV } from "../../../src/telegram/protocol.ts";
import { createWebhookHandler } from "../../../src/telegram/webhook.ts";

const { URL, SERVICE_ROLE_KEY } = SUPABASE_ENV;
const { BOT_TOKEN, WEBHOOK_SECRET } = TELEGRAM_ENV;
const { missingEnvironmentVariable } = TELEGRAM_COPY;

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(missingEnvironmentVariable(name));
  return value;
}

Deno.serve(createWebhookHandler({
  secret: requiredEnv(WEBHOOK_SECRET),
  checkDatabase: createDatabaseHealthcheck(
    requiredEnv(URL),
    requiredEnv(SERVICE_ROLE_KEY),
  ),
  sendMessage: createSendMessage(requiredEnv(BOT_TOKEN)),
}));
