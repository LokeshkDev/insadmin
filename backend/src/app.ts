import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import morgan from 'morgan';
import multer from 'multer';
import path from 'path';
import { Image } from './db/models/Image';
import { Section } from './db/models/Section';
import { getUploadDir } from './middleware/upload';
import authRouter from './routes/auth';
import guidanceRouter from './routes/guidance';
import imagesRouter from './routes/images';
import infoPointsRouter from './routes/infoPoints';
import locationsRouter from './routes/locations';
import publishRouter from './routes/publish';
import sectionsRouter from './routes/sections';
import settingsRouter from './routes/settings';
import syncRouter from './routes/sync';
import voiceRouter from './routes/voice';

const app = express();

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(cors({ origin: '*' }));
app.use(morgan('combined'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many authentication requests, please try again later.',
  },
});

const publicDir = path.resolve(__dirname, '..', 'public');
app.use(express.static(publicDir));

app.get('/', (_req: Request, res: Response) => {
  res.redirect('/admin/login');
});

app.get('/admin', (_req: Request, res: Response) => {
  res.redirect('/admin/login');
});

app.get('/admin/login', (_req: Request, res: Response) => {
  res.sendFile(path.join(publicDir, 'admin-login.html'));
});

app.get('/admin/dashboard', (_req: Request, res: Response) => {
  res.sendFile(path.join(publicDir, 'admin.html'));
});

app.get('/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'navy-aircraft-museum-backend' });
});

app.use('/api/auth', authRateLimiter, authRouter);
app.use('/api/locations', locationsRouter);
app.use('/api/sections', sectionsRouter);
app.use('/api/info-points', infoPointsRouter);
app.use('/api/images', imagesRouter);
app.use('/api/guidance', guidanceRouter);
app.use('/api/sync', syncRouter);
app.use('/api/content', syncRouter);
app.use('/api/publish', publishRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/voice', voiceRouter);

app.use('/uploads', express.static(getUploadDir()));

// Fallback: serve uploaded image buffer from MongoDB when ephemeral disk (e.g. Render) resets
app.get(
  '/uploads/:filename',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const safeName = path.basename(req.params.filename);
      const imageDoc = await Image.findOne({ filename: safeName })
        .select('+data +mimeType')
        .lean();

      if (imageDoc && imageDoc.data) {
        const rawData = imageDoc.data as unknown;
        const buf = Buffer.isBuffer(rawData)
          ? rawData
          : Buffer.from((rawData as { buffer?: Uint8Array }).buffer || (rawData as Uint8Array));

        res.setHeader('Content-Type', imageDoc.mimeType || 'image/jpeg');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.send(buf);
        return;
      }

      const secDoc = await Section.findOne({ 'coverImage.filename': safeName })
        .select('+coverImage.data +coverImage.mimeType')
        .lean();

      if (!secDoc?.coverImage?.data) {
        res.status(404).json({ error: 'Image not found' });
        return;
      }

      const rawSecData = secDoc.coverImage.data as unknown;
      const secBuf = Buffer.isBuffer(rawSecData)
        ? rawSecData
        : Buffer.from((rawSecData as { buffer?: Uint8Array }).buffer || (rawSecData as Uint8Array));

      res.setHeader('Content-Type', secDoc.coverImage.mimeType || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(secBuf);
    } catch (error) {
      next(error);
    }
  }
);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use(
  (
    err: Error & { statusCode?: number; status?: number },
    _req: Request,
    res: Response,
    _next: NextFunction
  ) => {
    console.error(err);

    if (err instanceof multer.MulterError) {
      res.status(400).json({ error: err.message });
      return;
    }

    const status = err.statusCode ?? err.status ?? 500;
    const message = err.message || 'Internal server error';
    res.status(status).json({ error: message });
  }
);

export default app;
