/**
 * SERVER LAYER
 * 
 * Pure HTTP API calls to the server.
 * NO business logic, NO database operations, NO sync logic.
 * 
 * This layer is responsible ONLY for communicating with the backend API.
 */

export * from './types';
export * as roundsApi from './rounds';
export * as clubsApi from './clubs';
export * as coursesApi from './courses';
export * as usersApi from './users';
