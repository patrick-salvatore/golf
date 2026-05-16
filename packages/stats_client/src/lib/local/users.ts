/**
 * LOCAL LAYER - Users Store
 */

import { db, type User } from '../db';
import type { LocalUser } from './types';

export const UsersLocalStore = {
  async getUser(): Promise<LocalUser | null> {
    return (await db.users.toCollection().first()) ?? null;
  },

  async saveUser(user: Omit<LocalUser, 'id'> | LocalUser): Promise<void> {
    await db.users.clear();
    await db.users.add(user as User);
  },

  async clearUser(): Promise<void> {
    await db.users.clear();
  },
};
