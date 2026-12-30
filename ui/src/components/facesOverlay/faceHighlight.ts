import { useSyncExternalStore } from 'react'

/**
 * The face the user points at, in the info panel's list of persons or on the
 * big photo beside it, so the other one shows it too. The panel and the photo
 * are rendered in different parts of the page, hence a small store of its own
 * instead of a React context.
 */
let highlightedFaceID: string | null = null
const listeners = new Set<() => void>()

export const setHighlightedFace = (faceID: string | null) => {
  if (highlightedFaceID === faceID) return
  highlightedFaceID = faceID
  listeners.forEach(listener => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The id of the face pointed at, or null */
export const useHighlightedFace = () =>
  useSyncExternalStore(subscribe, () => highlightedFaceID)
