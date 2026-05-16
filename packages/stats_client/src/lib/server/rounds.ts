/**
 * SERVER LAYER - Rounds API
 *
 * Pure HTTP calls to server endpoints.
 * No business logic, no database operations.
 */

import api from '~/api/client';
import type { ServerRound } from './types';

export async function getRounds(): Promise<ServerRound[]> {
  const response = await api.get('/rounds');
  return response.data.data;
}

/** POST /rounds — creates a new round, returns the server round with its assigned ID */
export async function createRound(round: unknown): Promise<ServerRound> {
  const response = await api.post('/rounds', { round });
  return response.data.data;
}

/** PUT /rounds/:id — updates an existing round by server ID */
export async function updateRound(serverId: number, round: unknown): Promise<ServerRound> {
  const response = await api.put(`/rounds/${serverId}`, { round });
  return response.data.data;
}

export async function deleteRound(id: number): Promise<void> {
  await api.delete(`/rounds/${id}`);
}
