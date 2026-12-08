import { Router } from 'express';
import * as C from '../controllers/noticeReportController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const noticeRouter = Router();
noticeRouter.use(requireAuth);
noticeRouter.get('/', C.listNotices);
noticeRouter.post('/overdue', requireRole('librarian'), C.sendOverdue);
noticeRouter.delete('/:id', requireRole('librarian'), C.removeNotice);

export const reportRouter = Router();
reportRouter.use(requireAuth, requireRole('librarian'));
reportRouter.get('/summary', C.summary);
reportRouter.get('/most-borrowed', C.mostBorrowedReport);
reportRouter.get('/most-borrowed.csv', C.mostBorrowedCsv);
