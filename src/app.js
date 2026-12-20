// Builds the Express app: middleware, routes and the error handler.
// [Topic: Middleware] built-in (express.json, express.static), third-party (helmet, cors),
// custom (requestLogger, requireAuth/requireRole) and error-handling (errorHandler).
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import path from 'node:path';
import { config } from './config.js';
import { requestLogger } from './middleware/logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import loanRoutes from './routes/loanRoutes.js';
import { bookRouter, copyRouter } from './routes/bookRoutes.js';
import { noticeRouter, reportRouter } from './routes/noticeReportRoutes.js';

export function createApp({ db }) {
  const app = express();
  app.locals.db = db;
  app.disable('x-powered-by');

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'https://covers.openlibrary.org', 'https://*.archive.org'],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        // Safari applies this even on http://localhost and then cannot load CSS/JS.
        // Render already serves the site over HTTPS, so it is not needed.
        upgradeInsecureRequests: null,
      },
    },
  }));
  app.use(cors({ origin: false })); // same-origin only: our own pages call our own API
  app.use(express.json({ limit: '100kb' }));
  app.use(requestLogger);

  app.get('/api/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/books', bookRouter);
  app.use('/api/copies', copyRouter);
  app.use('/api/loans', loanRoutes);
  app.use('/api/notices', noticeRouter);
  app.use('/api/reports', reportRouter);
  app.use('/api', notFoundHandler);

  // Pages: /architecture and /compare map to their HTML files.
  app.use(express.static(config.publicDir, {
    extensions: ['html'],
    setHeaders: (res, file) => {
      // the service worker must always be fresh, or phones keep an old version of the app
      if (file.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  app.get('/{*splat}', (req, res) => res.status(404).sendFile(path.join(config.publicDir, '404.html')));

  app.use(errorHandler);
  return app;
}
