export const HTTP_METHOD = {
  GET: "GET",
  POST: "POST",
} as const;

const { POST } = HTTP_METHOD;
export const CONTENT_TYPE_HEADER = "content-type";
export const JSON_HEADERS = {
  [CONTENT_TYPE_HEADER]: "application/json",
} as const;
export const ALLOW_POST_HEADERS = { Allow: POST } as const;
export const CLOSE_CONNECTION_HEADERS = { connection: "close" } as const;
export const REJECT_REDIRECTS = "error";

export const HTTP_STATUS = {
  OK: 200,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  REQUEST_TIMEOUT: 408,
  PAYLOAD_TOO_LARGE: 413,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  BAD_GATEWAY: 502,
  SERVICE_UNAVAILABLE: 503,
} as const;
