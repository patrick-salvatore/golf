/**
 * SERVER LAYER - Users API
 * 
 * Pure HTTP calls to server endpoints.
 * No business logic, no database operations.
 */

import api from '~/api/client';
import type { ServerUser } from './types';

export async function getCurrentUser(): Promise<ServerUser> {
  const response = await api.get('/me');
  return response.data.data;
}

export async function login(username: string, password: string): Promise<{ token: string; user: ServerUser }> {
  const response = await api.post('/login', { username, password });
  return response.data.data;
}

export async function signup(username: string, password: string): Promise<{ token: string; user: ServerUser }> {
  const response = await api.post('/signup', { username, password });
  return response.data.data;
}
