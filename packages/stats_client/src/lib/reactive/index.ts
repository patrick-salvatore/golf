/**
 * REACTIVE LAYER
 * 
 * SolidJS reactive primitives for UI components.
 * This is the ONLY layer that UI code should import.
 * 
 * The reactive layer:
 * - Provides reactive queries that auto-update when database changes
 * - Provides mutations with loading/error states
 * - Wraps the local layer with SolidJS reactivity
 * 
 * UI code should NEVER import from the local or server layers directly.
 */

export * from './queries';
export * from './mutations';

// Re-export types for convenience
export type { 
  LocalRound, 
  LocalHole, 
  LocalClub, 
  LocalCourse, 
  LocalUser 
} from '../local';
