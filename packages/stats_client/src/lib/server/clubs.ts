/**
 * SERVER LAYER - Clubs/Bag API
 * 
 * Pure HTTP calls to server endpoints.
 * No business logic, no database operations.
 */

import api from '~/api/client';
import type { ServerClub } from './types';
import type { ClubDefinition } from '../db';

export async function getBag(): Promise<ServerClub[]> {
  const response = await api.get('/bag');
  return response.data.data;
}

export async function createBag(clubDefinitionIds: number[]): Promise<ServerClub[]> {
  const response = await api.post('/bag', { club_definition_ids: clubDefinitionIds });
  return response.data.data;
}

export async function updateBag(clubDefinitionIds: number[]): Promise<ServerClub[]> {
  const response = await api.put('/bag', { club_definition_ids: clubDefinitionIds });
  return response.data.data;
}

export async function getClubDefinitions(): Promise<ClubDefinition[]> {
  const response = await api.get('/club_definitions');
  return response.data.data;
}
