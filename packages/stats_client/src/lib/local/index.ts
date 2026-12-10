/**
 * LOCAL LAYER
 *
 * Local-first database operations.
 * - Every write goes to IndexedDB immediately (notSynced: true)
 * - Server push is attempted right away if online
 * - syncPending() on bootstrap retries any notSynced:true entities
 *
 * UI code should NEVER import from this layer directly.
 * Use ~/lib/reactive instead.
 */

export * from './types';
export * from './utils';
export { RoundsLocalStore } from './rounds';
export { HolesLocalStore } from './holes';
export { ShotsLocalStore } from './shots';
export { ClubsLocalStore } from './clubs';
export { CoursesLocalStore } from './courses';
export { UsersLocalStore } from './users';
export { syncPending } from './sync';
