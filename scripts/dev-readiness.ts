import process from "node:process";

import { readElapsedMilliseconds } from "../src/telegram/start-timing.ts";
import {
  DEV_RUNNER_COPY,
  DEV_TERMINAL_ENV,
  DEV_TERMINAL_STYLE,
} from "./dev-telegram.constants.ts";
import { hasLocalCards } from "./local-supabase.ts";

const { ready, catalogEmpty, catalogUnavailable, startupDuration } =
  DEV_RUNNER_COPY;
const { NO_COLOR, NODE_DISABLE_COLORS, TERM } = DEV_TERMINAL_ENV;
const { BOLD_GREEN, RESET, DUMB_TERM } = DEV_TERMINAL_STYLE;

interface ReadinessOptions {
  readCatalog?: (signal: AbortSignal) => Promise<boolean>;
  writeLine?: (message: string) => void;
  isTerminal?: boolean;
  env?: NodeJS.ProcessEnv;
  startedAt?: number;
  now?: () => number;
}

export function writeDevTiming(
  line: string,
  writeLine: (message: string) => void = console.log,
): void {
  try {
    writeLine(line);
  } catch {
    return;
  }
}

export async function registerAndReportDevReadiness(
  registerWebhook: () => Promise<void>,
  signal: AbortSignal,
  {
    readCatalog = hasLocalCards,
    writeLine = console.log,
    isTerminal = process.stdout.isTTY === true,
    env = process.env,
    startedAt,
    now,
  }: ReadinessOptions = {},
): Promise<void> {
  signal.throwIfAborted();
  await registerWebhook();
  signal.throwIfAborted();
  const elapsed = readElapsedMilliseconds(startedAt, now);
  if (elapsed !== undefined) {
    writeDevTiming(startupDuration(elapsed), writeLine);
  }
  const isColorDisabled = Boolean(env[NO_COLOR] || env[NODE_DISABLE_COLORS]) ||
    env[TERM] === DUMB_TERM;
  const isColorEnabled = isTerminal && !isColorDisabled;
  writeLine(isColorEnabled ? `${BOLD_GREEN}${ready}${RESET}` : ready);

  const isCatalogPopulated = await readCatalog(signal).catch(() => undefined);
  signal.throwIfAborted();
  if (isCatalogPopulated === undefined) return writeLine(catalogUnavailable);
  if (!isCatalogPopulated) writeLine(catalogEmpty);
}
