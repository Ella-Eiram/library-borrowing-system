import { Router } from 'express';
import * as Users from '../controllers/userController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);
router.get('/', requireRole('librarian'), Users.list);
router.post('/', requireRole('librarian'), Users.create);
router.get('/:id', Users.getOne); // students: own account only (checked in controller)
router.put('/:id', Users.update);
router.delete('/:id', requireRole('librarian'), Users.remove);
export default router;
