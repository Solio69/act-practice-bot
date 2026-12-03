export const DRAW_CARD_WITH_STATUS_RPC = "act_draw_card_with_status";
export const RESTART_CATEGORY_RPC = "act_restart_category";
export const RESET_CARD_PROGRESS_RPC = "act_reset_card_progress";
export const READ_CARD_MENU_STATE_RPC = "act_read_card_menu_state";
export const READ_ACTIVE_CARD_RPC = "act_read_active_card_with_reset_version";
export const READ_CARD_RESET_VERSION_RPC = "act_read_card_reset_version";
export const READ_CARD_RESET_EPOCH_RPC = "act_read_card_reset_epoch";
export const CAN_DELIVER_CARD_UPDATE_RPC = "act_can_deliver_card_update";
export const CARD_ISSUANCE_RPC_TIMEOUT_MS = 5_000;
export const CATALOG_CARD_ID_PATTERN = /^[A-Z][0-9]{2}$/u;
export const CATALOG_CARD_IMAGE_PATTERN = /^[0-9a-f]{64}\.png$/u;

export const CARD_ISSUANCE_COPY = {
  drawFailed: "Card draw failed",
  restartFailed: "Card category restart failed",
  menuStateFailed: "Reading card menu state failed",
  activeCardFailed: "Reading active card failed",
  resetVersionFailed: "Reading card reset version failed",
  resetEpochFailed: "Reading card reset epoch failed",
  resetProgressFailed: "Resetting card progress failed",
  deliveryCheckFailed: "Checking card update delivery failed",
} as const;
