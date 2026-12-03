export const REGISTER_MENU_START_RPC = "act_register_menu_start";
export const RESET_MENU_START_RPC = "act_reset_menu_start";
export const MENU_STATE_TIMEOUT_MS = 5_000;
export const MENU_ENTRIES_TABLE = "act_menu_entries";
export const MENU_ENTRIES_COLUMN = {
  userId: "telegram_user_id",
  deckId: "deck_id",
  entryVersion: "entry_version",
} as const;
export const MENU_START_REGISTRATION_FAILED = "Menu start registration failed";
export const MENU_START_VERSION_READ_FAILED = "Menu start version read failed";
export const MENU_START_RESET_FAILED = "Menu start reset failed";
export const SERVER_CLIENT_OPTIONS = {
  auth: { autoRefreshToken: false, persistSession: false },
};
export const SUPABASE_ENV = {
  URL: "SUPABASE_URL",
  SERVICE_ROLE_KEY: "SUPABASE_SERVICE_ROLE_KEY",
};
