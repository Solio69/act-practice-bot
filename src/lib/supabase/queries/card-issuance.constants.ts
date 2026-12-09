export const READ_CARD_MENU_STATE_RPC = "act_read_card_menu_with_favorites";
export const READ_ACTIVE_CARD_RPC = "act_read_active_card_with_reset_version";
export const READ_CARD_RESET_VERSION_RPC = "act_read_card_reset_version";
export const CAN_DELIVER_DECK_RESPONSE_RPC = "act_can_deliver_deck_response";
export const DRAW_FAVORITE_RPC = "act_draw_saved_favorite";

export const CARD_ISSUANCE_COPY = {
  drawFailed: "Card draw failed",
  favoriteDrawFailed: "Favorite card draw failed",
  restartFailed: "Card category restart failed",
  menuStateFailed: "Reading card menu state failed",
  activeCardFailed: "Reading active card failed",
  resetVersionFailed: "Reading card reset version failed",
  resetProgressFailed: "Resetting card progress failed",
  deliveryCheckFailed: "Checking deck response delivery failed",
} as const;
