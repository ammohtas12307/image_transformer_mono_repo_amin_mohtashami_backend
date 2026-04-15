import { Router } from 'express';
import multer from 'multer';
import {
  uploadAndProcessImage,
  deleteImage,
  checkStatus,
  getImageHistory,
} from '../controllers/imageController.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage() });

router.get('/', getImageHistory);
router.post('/upload', upload.single('image'), uploadAndProcessImage);
router.get('/status/:id', checkStatus);
router.delete('/:id', deleteImage);

export default router;
