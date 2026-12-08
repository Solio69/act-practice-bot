export const DEV_PROXY_RECEIVED_AT_HEADER = "x-act-dev-proxy-received-at";
export const DEV_START_TIMING_HEADER = "x-act-dev-start-timing";
export const DEV_PROXY_RECEIVED_AT_PATTERN = /^[1-9]\d*$/u;

export const START_TIMING_STEP = {
  ACCESS: "access_ms",
  REGISTER: "register_ms",
  MENU: "menu_ms",
  TELEGRAM: "telegram_ms",
} as const;

export const START_TIMING_RESULT = {
  FIRST: "first",
  REPEAT: "repeat",
  SUPPRESSED: "suppressed",
} as const;
