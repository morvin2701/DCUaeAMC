// Errors a route throws on purpose (bad input, not found …). The error handler turns
// them into a JSON response with the right HTTP status.
export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const badRequest = (msg, code = 'BAD_REQUEST') => new HttpError(400, msg, code);
export const unauthorized = (msg = 'Not signed in', code = 'UNAUTHORIZED') => new HttpError(401, msg, code);
export const notFound = (msg = 'Not found', code = 'NOT_FOUND') => new HttpError(404, msg, code);

/** Wrap an async route handler so a thrown error reaches the error middleware (Express 4 does not do this). */
export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const forbidden = (message = 'Forbidden', code = 'FORBIDDEN') => new HttpError(403, message, code);
