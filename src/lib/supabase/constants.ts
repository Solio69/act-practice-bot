export const APPLY_DECK_ACTION_RPC = "act_apply_deck_action";
export const ENSURE_USER_DECK_ACCESS_RPC = "act_ensure_user_deck_access";
export const SUPABASE_RPC_TIMEOUT_MS = 5_000;
export const DECK_ACTION = {
  START: "start",
  DRAW: "draw",
  RESTART: "restart",
  RESET: "reset",
} as const;
export const MENU_START_REGISTRATION_FAILED = "Menu start registration failed";
export const DECK_ACCESS_READ_FAILED = "Reading deck access failed";
export const SERVER_CLIENT_OPTIONS = {
  auth: { autoRefreshToken: false, persistSession: false },
};
export const SUPABASE_ENV = {
  URL: "SUPABASE_URL",
  SERVICE_ROLE_KEY: "SUPABASE_SERVICE_ROLE_KEY",
};
