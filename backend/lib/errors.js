/**
 * An answer the client can act on: the site shows its own text for `code` in the
 * right language, `message` is a plain Russian fallback.
 */
class ApiError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

module.exports = { ApiError };
