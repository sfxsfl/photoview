import { useEffect, useState } from 'react'

export type AlbumViewMode = 'grid' | 'list'

const STORAGE_KEY = 'albumViewMode'
const listeners = new Set<(mode: AlbumViewMode) => void>()

export const getAlbumViewMode = (): AlbumViewMode => {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'list' ? 'list' : 'grid'
  } catch {
    return 'grid'
  }
}

export const setAlbumViewMode = (mode: AlbumViewMode) => {
  try {
    localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    // storage unavailable: keep the mode for this page only
  }
  listeners.forEach(listener => listener(mode))
}

/** The chosen album view, shared by every album list and kept between visits. */
export const useAlbumViewMode = (): [
  AlbumViewMode,
  (m: AlbumViewMode) => void
] => {
  const [mode, setMode] = useState<AlbumViewMode>(getAlbumViewMode)

  useEffect(() => {
    listeners.add(setMode)
    return () => {
      listeners.delete(setMode)
    }
  }, [])

  return [mode, setAlbumViewMode]
}
