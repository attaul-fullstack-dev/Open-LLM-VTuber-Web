/** Peer notifications contain no memory data; fetch the authoritative snapshot. */
export function isPeerMemoryInvalidation(type: string): boolean {
  return type === 'character-memory-changed';
}
