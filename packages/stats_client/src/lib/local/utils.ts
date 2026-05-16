/**
 * LOCAL LAYER - Utility Functions
 * 
 * Helper functions for the local layer.
 */

export function isOnline(): boolean {
  return typeof navigator !== 'undefined' ? navigator.onLine : true;
}

export function generateTempId(): number {
  return -Math.floor(Math.random() * 1_000_000_000);
}
