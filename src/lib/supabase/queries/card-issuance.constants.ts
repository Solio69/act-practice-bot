export const DRAW_CARD_WITH_STATUS_RPC = "act_draw_card_with_status";
export const RESTART_CATEGORY_RPC = "act_restart_category";
export const READ_CARD_MENU_STATE_RPC = "act_read_card_menu_state";
export const READ_ACTIVE_CARD_RPC = "act_read_active_card";
export const CARD_ISSUANCE_RPC_TIMEOUT_MS = 5_000;
export const CATALOG_CARD_ID_PATTERN = /^[A-Z][0-9]{2}$/u;
export const CATALOG_CARD_IMAGE_PATTERN = /^[0-9a-f]{64}\.png$/u;

export const CARD_ISSUANCE_COPY = {
  drawFailed: "Card draw failed",
  restartFailed: "Card category restart failed",
  menuStateFailed: "Reading card menu state failed",
  activeCardFailed: "Reading active card failed",
} as const;
