import { NextFunction, Request, Response, Router } from 'express';
import jwt from 'jsonwebtoken';
import { AdminUser } from '../db/models/AdminUser';
import { getJwtSecret } from '../middleware/auth';

const router = Router();

router.post(
  '/setup',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, password } = req.body ?? {};

      if (
        typeof email !== 'string' ||
        !email.trim() ||
        !email.includes('@') ||
        typeof password !== 'string' ||
        password.length < 6
      ) {
        res.status(400).json({
          error:
            'Valid email and password (minimum 6 characters) are required',
        });
        return;
      }

      const existingCount = await AdminUser.countDocuments();
      if (existingCount > 0) {
        res.status(403).json({
          error: 'Admin user already exists. Setup is locked.',
        });
        return;
      }

      const passwordHash = await AdminUser.hashPassword(password);
      const admin = await AdminUser.create({
        email: email.trim().toLowerCase(),
        passwordHash,
      });

      res.status(201).json({
        message: 'Admin user created successfully',
        email: admin.email,
      });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/login',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, password } = req.body ?? {};

      if (
        typeof email !== 'string' ||
        !email.trim() ||
        typeof password !== 'string' ||
        !password
      ) {
        res.status(400).json({ error: 'Email and password are required' });
        return;
      }

      const user = await AdminUser.findByEmail(email);
      if (!user) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const isMatch = await user.comparePassword(password);
      if (!isMatch) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const expiresIn = (process.env.JWT_EXPIRES_IN ||
        '8h') as jwt.SignOptions['expiresIn'];

      const token = jwt.sign(
        {
          userId: String(user._id),
          email: user.email,
        },
        getJwtSecret(),
        { expiresIn }
      );

      res.json({
        token,
        expiresIn: process.env.JWT_EXPIRES_IN || '8h',
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
