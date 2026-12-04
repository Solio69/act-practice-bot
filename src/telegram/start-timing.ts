import { MILLISECONDS_PER_SECOND } from "../lib/time.constants.ts";
import { isRecord, isSafeInteger } from "../lib/validation.ts";
import {
  DEV_PROXY_RECEIVED_AT_PATTERN,
  DEV_START_TIMING_HEADER,
  START_TIMING_RESULT,
  START_TIMING_STEP,
} from "./start-timing.constants.ts";

export type StartTimingStep =
  typeof START_TIMING_STEP[keyof typeof START_TIMING_STEP];
type StartTimingResult =
  typeof START_TIMING_RESULT[keyof typeof START_TIMING_RESULT];

const { ACCESS, REGISTER, MENU, TELEGRAM } = START_TIMING_STEP;
const { FIRST, REPEAT, SUPPRESSED } = START_TIMING_RESULT;

export interface StartTiming {
  measure<T>(step: StartTimingStep, operation: () => Promise<T>): Promise<T>;
  setResult(result: StartTimingResult): void;
  attach(response: Response): Response;
}

export type StartTimingSnapshot = Record<StartTimingStep, number | null> & {
  webhook_age_ms: number | null;
  edge_ms: number;
  result: StartTimingResult | null;
};

const readMonotonicTime = () => performance.now();

export function readTimingTick(
  now: () => number = readMonotonicTime,
): number | undefined {
  try {
    const tick = now();
    if (Number.isFinite(tick)) return tick;
  } catch {
    return;
  }
}

export function readElapsedMilliseconds(
  startedAt: number | undefined,
  now?: () => number,
): number | undefined {
  if (startedAt === undefined) return;
  const finishedAt = readTimingTick(now);
  const isValidEnd = finishedAt !== undefined && finishedAt >= startedAt;
  if (!isValidEnd) return;
  const elapsed = Math.round(finishedAt - startedAt);
  if (isDuration(elapsed)) return elapsed;
}

function isDuration(value: unknown): value is number {
  return isSafeInteger(value) && value >= 0;
}

function isOptionalDuration(value: unknown): value is number | null {
  return value === null || isDuration(value);
}

function readDeliveryAge(
  receivedAt: number,
  messageDate: unknown,
): number | null {
  if (!isSafeInteger(messageDate) || messageDate <= 0) return null;
  const sentAt = messageDate * MILLISECONDS_PER_SECOND;
  const age = receivedAt - sentAt;
  return isDuration(age) ? age : null;
}

export function createStartTiming(
  proxyReceivedAt: string | null,
  messageDate: unknown,
  edgeStartedAt: number,
  now?: () => number,
): StartTiming | undefined {
  const isExpectedProxyMarker = proxyReceivedAt !== null &&
    DEV_PROXY_RECEIVED_AT_PATTERN.test(proxyReceivedAt);
  if (!isExpectedProxyMarker) return;
  const receivedAt = Number(proxyReceivedAt);
  if (!isSafeInteger(receivedAt)) return;

  const deliveryAge = readDeliveryAge(receivedAt, messageDate);
  const steps: Record<StartTimingStep, number | null> = {
    [ACCESS]: null,
    [REGISTER]: null,
    [MENU]: null,
    [TELEGRAM]: null,
  };
  let result: StartTimingResult | null = null;
  return {
    async measure<T>(
      step: StartTimingStep,
      operation: () => Promise<T>,
    ): Promise<T> {
      const stepStartedAt = readTimingTick(now);
      try {
        return await operation();
      } finally {
        steps[step] = readElapsedMilliseconds(stepStartedAt, now) ?? null;
      }
    },
    setResult(value) {
      result = value;
    },
    attach(response) {
      const elapsed = readElapsedMilliseconds(edgeStartedAt, now);
      if (elapsed === undefined) return response;

      const snapshot: StartTimingSnapshot = {
        webhook_age_ms: deliveryAge,
        edge_ms: elapsed,
        ...steps,
        result,
      };
      try {
        response.headers.set(DEV_START_TIMING_HEADER, JSON.stringify(snapshot));
      } catch {
        return response;
      }
      return response;
    },
  };
}

export function readStartTiming(
  value: string | null,
): StartTimingSnapshot | undefined {
  if (value === null) return;

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return;
  }
  if (!isRecord(parsed)) return;

  const {
    webhook_age_ms,
    edge_ms,
    access_ms,
    register_ms,
    menu_ms,
    telegram_ms,
    result,
    ...extraFields
  } = parsed;
  const isExpectedShape = Object.keys(extraFields).length === 0;
  const isExpectedResult = result === null || result === FIRST ||
    result === REPEAT || result === SUPPRESSED;
  const isExpectedDuration = isOptionalDuration(webhook_age_ms) &&
    isDuration(edge_ms) && isOptionalDuration(access_ms) &&
    isOptionalDuration(register_ms) && isOptionalDuration(menu_ms) &&
    isOptionalDuration(telegram_ms);
  if (!isExpectedShape || !isExpectedResult || !isExpectedDuration) return;

  return {
    webhook_age_ms,
    edge_ms,
    access_ms,
    register_ms,
    menu_ms,
    telegram_ms,
    result,
  };
}
