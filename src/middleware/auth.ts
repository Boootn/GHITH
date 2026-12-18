import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import type { UserRole } from '../shared/types.ts';

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: UserRole;
  preferredLang: string;
  stateCode: string | null;
  organization: string | null;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  appUser?: AppUser;
}

export async function upsertAppUser(decoded: DecodedIdToken): Promise<AppUser> {
  const email = decoded.email ?? '';
  const displayName = typeof decoded.name === 'string' ? decoded.name : null;

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.uid, decoded.uid))
    .limit(1);

  if (existing.length > 0) {
    const current = existing[0];
    if (current.email !== email || (displayName && !current.displayName)) {
      const updated = await db
        .update(users)
        .set({
          email,
          displayName: current.displayName ?? displayName,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, decoded.uid))
        .returning();
      return {
        id: updated[0].id,
        uid: updated[0].uid,
        email: updated[0].email,
        displayName: updated[0].displayName,
        role: updated[0].role as UserRole,
        preferredLang: updated[0].preferredLang,
        stateCode: updated[0].stateCode,
        organization: updated[0].organization,
      };
    }
    return {
      id: current.id,
      uid: current.uid,
      email: current.email,
      displayName: current.displayName,
      role: current.role as UserRole,
      preferredLang: current.preferredLang,
      stateCode: current.stateCode,
      organization: current.organization,
    };
  }

  // First registered user becomes super_admin so platform setup is immediately usable
  const allUsers = await db.select({ id: users.id }).from(users).limit(1);
  const initialRole: UserRole = allUsers.length === 0 ? 'super_admin' : 'participant';

  const inserted = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email,
      displayName,
      role: initialRole,
      preferredLang: 'ar',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email, updatedAt: new Date() },
    })
    .returning();

  return {
    id: inserted[0].id,
    uid: inserted[0].uid,
    email: inserted[0].email,
    displayName: inserted[0].displayName,
    role: inserted[0].role as UserRole,
    preferredLang: inserted[0].preferredLang,
    stateCode: inserted[0].stateCode,
    organization: inserted[0].organization,
  };
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.appUser = await upsertAppUser(decoded);
  } catch (error) {
    console.warn('Optional auth token invalid:', error);
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.appUser = await upsertAppUser(decoded);
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const requireRole = (roles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.appUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!roles.includes(req.appUser.role)) {
      res.status(403).json({ error: 'Forbidden: Insufficient role permissions' });
      return;
    }
    next();
  };
};
