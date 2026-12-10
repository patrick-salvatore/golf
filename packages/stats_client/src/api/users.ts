import api from './client';
import type { ServerUser } from '~/lib/server/types';

export async function createUser(username: string) {
  const response = await api.post(`/users`, { username });
  return response.data;
}

export async function getMe(): Promise<ServerUser> {
  const response = await api.get(`/me`);
  return response.data.data;
}

export async function updateMe(attrs: {
  display_name?: string | null;
  handicap_index?: number | null;
}): Promise<ServerUser> {
  const response = await api.put(`/me`, attrs);
  return response.data.data;
}

export async function searchUsers(query: string): Promise<ServerUser[]> {
  const response = await api.get(`/users/search`, { params: { q: query } });
  return response.data.data || [];
}
