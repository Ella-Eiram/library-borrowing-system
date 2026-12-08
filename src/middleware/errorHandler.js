// Error-handling middleware (4 parameters). Every error leaves the API as { "error": "..." }.
import { HttpError } from '../utils/httpError.js';
import { config } from '../config.js';

export function notFoundHandler(req, res, next) {
  next(new HttpError(404, `No API route for ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let status = err.status ?? 500;
  let message = err.message;

  if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'The request body is not valid JSON.';
  } else if (err.code === 'SQLITE_CONSTRAINT') {
    status = 409;
    if (/UNIQUE.*users\.email/.test(err.message)) message = 'That email is already registered.';
    else if (/UNIQUE.*users\.id_number/.test(err.message)) message = 'That ID number is already used by another account.';
    else if (/UNIQUE.*books\.isbn/.test(err.message)) message = 'A book with that ISBN is already in the catalog.';
    else if (/FOREIGN KEY/.test(err.message)) message = 'This record is still linked to loan history, so it cannot be deleted.';
    else message = 'That change conflicts with existing data.';
  } else if (!(err instanceof HttpError) && status === 500) {
    console.error(err);
    message = 'Something went wrong on the server. Please try again.';
  }

  const body = { error: message };
  if (err.details && status === 400) body.fields = err.details;
  if (config.env === 'development' && status === 500) body.debug = err.message;
  res.status(status).json(body);
}
