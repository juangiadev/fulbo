export const PRIVATE_PLAYER_FIELDS = [
  'ability',
  'injury',
  'misses',
  'velocidad',
  'posicion',
] as const;

export type PrivatePlayerField = (typeof PRIVATE_PLAYER_FIELDS)[number];
