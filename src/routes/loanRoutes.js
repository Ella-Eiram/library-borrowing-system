import { Router } from 'express';
import * as Loans from '../controllers/loanController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);
router.get('/', Loans.list);
router.get('/standing', Loans.standing); // student: own standing
router.get('/standing/:userId', requireRole('librarian'), Loans.standing);
router.get('/:id', Loans.getOne);
router.post('/', Loans.create);
router.patch('/:id/return', requireRole('librarian'), Loans.returnBook);
router.patch('/:id/pay', requireRole('librarian'), Loans.payFine);
router.delete('/:id', requireRole('librarian'), Loans.remove);
export default router;
