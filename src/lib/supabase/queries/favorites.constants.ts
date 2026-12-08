export const READ_CARD_FAVORITE_RPC = "act_read_card_favorite";
export const SET_CARD_FAVORITE_RPC = "act_set_card_favorite";
export const READ_FAVORITE_VIEW_RPC = "act_read_favorite_view";
export const REMOVE_SAVED_FAVORITE_RPC = "act_remove_saved_favorite";
export const ACTIVATE_SAVED_FAVORITE_RPC = "act_activate_saved_favorite";
export const FAVORITE_QUERY_COPY = {
  readFailed: "Reading card favorite failed",
  saveFailed: "Saving card favorite failed",
  listFailed: "Reading favorites failed",
  removeFailed: "Removing saved favorite failed",
  activateFailed: "Activating saved favorite failed",
} as const;
