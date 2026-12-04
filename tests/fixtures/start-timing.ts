import { HTTP_STATUS } from "../../src/lib/http.ts";

const proxyReceivedAt = "1700000001750";
const messageDate = 1700000000;
const edgeStartedAt = 100.25;
const measuredAge = 1750;
const edgeDuration = 50;
const noDuration = null;
const noResult = null;
const nominalStatus = HTTP_STATUS.SERVICE_UNAVAILABLE;
const stampHeader = "x-act-dev-start-timing";
const responseBody = "existing response body";
const unavailable = new Error("Synthetic dependency failure");
export const timingClockFailure = new Error("Synthetic timing clock failure");
const accessResult = true;

const recordedSnapshot = {
  webhook_age_ms: measuredAge,
  edge_ms: edgeDuration,
  access_ms: 5,
  register_ms: 9,
  menu_ms: noDuration,
  telegram_ms: noDuration,
  result: noResult,
};

export const recorder = {
  proxyReceivedAt,
  messageDate,
  edgeStartedAt,
  ticks: [105.1, 110.5, 115.1, 124.4, 150.25],
  nominalStatus,
  stampHeader,
  responseBody,
  unavailable,
  accessResult,
  encoded: JSON.stringify(recordedSnapshot),
  expected: recordedSnapshot,
};

export const withoutAge = {
  proxyReceivedAt,
  edgeStartedAt,
  end: edgeStartedAt + edgeDuration,
  messageDates: [undefined, messageDate + 3, String(messageDate)],
  stampHeader,
  expected: {
    ...recordedSnapshot,
    webhook_age_ms: noDuration,
    access_ms: noDuration,
    register_ms: noDuration,
    result: "repeat",
  },
};

export const invalidProxyMarkers = [
  null,
  "",
  "0",
  "019999",
  "1700000001750.1",
  "1700000001750, 1700000001751",
  "9007199254740992",
];

const { menu_ms: _missingStage, ...missingStageSnapshot } = recordedSnapshot;
export const invalidTimingHeaders = [
  null,
  "{broken",
  JSON.stringify({ ...recordedSnapshot, extra: "unlisted attribute" }),
  JSON.stringify({ ...recordedSnapshot, access_ms: "5" }),
  JSON.stringify({ ...recordedSnapshot, edge_ms: null }),
  JSON.stringify({ ...recordedSnapshot, telegram_ms: -1 }),
  JSON.stringify({ ...recordedSnapshot, result: "other" }),
  JSON.stringify(missingStageSnapshot),
];
