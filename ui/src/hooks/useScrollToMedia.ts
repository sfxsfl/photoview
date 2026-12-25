import { useEffect, useRef, useState } from 'react'

type ScrollToMediaArgs<D> = {
  /** the photo to show, e.g. from ?photo= */
  mediaID: string | null
  /** the ids of the photos loaded so far */
  loadedIDs: string[]
  loading: boolean
  fetchMore(args: { variables: { offset: number } }): Promise<{ data: D }>
  getItems(data: D): unknown[]
}

/** How long the photo stays outlined */
export const HIGHLIGHT_MS = 4000

/**
 * Scrolls a gallery to a photo and outlines it for a while, loading further
 * pages until the photo is among them: "open folder" leads to the photo in
 * its album, which may hold thousands.
 */
const useScrollToMedia = <D>({
  mediaID,
  loadedIDs,
  loading,
  fetchMore,
  getItems,
}: ScrollToMediaArgs<D>) => {
  const [shown, setShown] = useState<string | null>(null)
  const fetching = useRef(false)
  const exhausted = useRef(false)
  const found = mediaID !== null && loadedIDs.includes(mediaID)

  useEffect(() => {
    exhausted.current = false
  }, [mediaID])

  useEffect(() => {
    if (mediaID === null || shown === mediaID || loading) return

    if (!found) {
      if (fetching.current || exhausted.current || loadedIDs.length === 0)
        return
      fetching.current = true
      fetchMore({ variables: { offset: loadedIDs.length } })
        .then(result => {
          if (getItems(result.data).length === 0) exhausted.current = true
        })
        .catch(() => (exhausted.current = true))
        .finally(() => (fetching.current = false))
      return
    }

    // after the gallery has drawn the photo
    const frame = window.requestAnimationFrame(() => {
      const elem = document.querySelector<HTMLElement>(
        `[data-media-gallery] [data-media-id="${CSS.escape(mediaID)}"]`
      )
      if (!elem) return
      setShown(mediaID)
      elem.scrollIntoView({ block: 'center' })
      elem.setAttribute('data-highlighted', 'true')
      window.setTimeout(
        () => elem.removeAttribute('data-highlighted'),
        HIGHLIGHT_MS
      )
    })
    return () => window.cancelAnimationFrame(frame)
  }, [mediaID, found, loading, loadedIDs.length, shown])
}

export default useScrollToMedia
