// A small Error subclass so every layer can `throw` an error that already knows its HTTP status.
// The error-handling middleware (src/middleware/errorHandler.js) turns it into { "error": "..." }.
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    if (details) this.details = details;
  }
}

export const badRequest = (msg, details) => new HttpError(400, msg, details);
export const unauthorized = (msg = 'Please log in first.') => new HttpError(401, msg);
export const forbidden = (msg = 'You do not have permission to do that.') => new HttpError(403, msg);
export const notFound = (msg = 'Record not found.') => new HttpError(404, msg);
export const conflict = (msg) => new HttpError(409, msg);
