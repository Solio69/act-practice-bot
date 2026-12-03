export interface TunnelAttempt {
  stdout: readonly string[];
  stderr: readonly string[];
  exitMessage?: string;
}

export const streamFinishedEvent = "end";

const cloudflareUrl = "https://example.trycloudflare.com";
const exitMessage = "cloudflared завершился с кодом 1.";
const requestFailed = "quick tunnel provisioning failed with status";
const requestFailedAtHost =
  'failed to request quick Tunnel: Post "https://api.trycloudflare.com';
const requestFailedTail = '/tunnel": context deadline exceeded\n';
const privateDetails = "test-private-connector-detail";
const firstRetryMs = 15_000;
const secondRetryMs = 30_000;

const rateLimited: TunnelAttempt = {
  stdout: [],
  stderr: [`${requestFailed} `, `429: ${privateDetails}\n`],
  exitMessage,
};
const forbidden: TunnelAttempt = {
  stdout: [],
  stderr: [`${requestFailed} 403\n`],
  exitMessage,
};
const ready: TunnelAttempt = {
  stdout: [],
  stderr: [`| ${cloudflareUrl} |\n`],
};

const firstRetry = [{ start: 1 }, { stop: 1 }, { wait: firstRetryMs }];

export const retryAfterRateLimit = {
  attempts: [rateLimited, ready],
  steps: [...firstRetry, { start: 2 }],
  url: cloudflareUrl,
};

export const retryAfterPartialServiceUrl = {
  attempts: [
    {
      stdout: [],
      stderr: [requestFailedAtHost, requestFailedTail],
      exitMessage,
    },
    ready,
  ],
  steps: [...firstRetry, { start: 2 }],
  url: cloudflareUrl,
};

export const rateLimitExhausted = {
  attempts: [rateLimited, rateLimited, rateLimited],
  steps: [
    ...firstRetry,
    { start: 2 },
    { stop: 2 },
    { wait: secondRetryMs },
    { start: 3 },
    { stop: 3 },
  ],
  error: /HTTP 429/,
  privateDetails,
};

export const permanentFailure = {
  attempts: [forbidden],
  steps: [{ start: 1 }, { stop: 1 }],
  error: /HTTP 403/,
};

export const cancelledDuringWait = {
  attempts: [rateLimited],
  steps: firstRetry,
  reason: new Error("Запуск DEV отменён."),
};
