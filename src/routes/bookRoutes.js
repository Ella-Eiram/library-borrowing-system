import { Router } from 'express';
import * as Books from '../controllers/bookController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const bookRouter = Router();
bookRouter.use(requireAuth);
bookRouter.get('/', Books.list);
bookRouter.get('/categories', Books.categories);
bookRouter.get('/lookup/:isbn', requireRole('librarian'), Books.lookup);
bookRouter.get('/:id', Books.getOne);
bookRouter.post('/', requireRole('librarian'), Books.create);
bookRouter.put('/:id', requireRole('librarian'), Books.update);
bookRouter.delete('/:id', requireRole('librarian'), Books.remove);
bookRouter.get('/:id/copies', Books.listCopies);
bookRouter.post('/:id/copies', requireRole('librarian'), Books.addCopy);

export const copyRouter = Router();
copyRouter.use(requireAuth, requireRole('librarian'));
copyRouter.put('/:id', Books.updateCopy);
copyRouter.delete('/:id', Books.removeCopy);
