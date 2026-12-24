type WithOwner =
  | { id?: string; ownerGroupName?: string | null }
  | null
  | undefined

/** The group a person belongs to, or null for a person of one's own photos */
export const faceOwner = (group: WithOwner) => group?.ownerGroupName ?? null

/**
 * Faces only move between persons of the same owner: a face of a family
 * photo never joins a private person, nor the other way round.
 */
export const sameFaceOwner = (a: WithOwner, b: WithOwner) =>
  faceOwner(a) === faceOwner(b)
