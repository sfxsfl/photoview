import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { authToken } from '../../../helpers/authentication'
import { PageMediaActionsProvider } from './pageMediaActions'

/** The photos and videos the user marked in the galleries of a page */
export type MediaSelectionState = {
  selected: Set<string>
  /**
   * Marks or unmarks a media. With range, every media from the one toggled
   * before up to this one gets the same mark, as with shift-click.
   */
  toggle(mediaID: string, range?: boolean): void
  /** Marks every media shown on the page */
  selectAll(): void
  clear(): void
  /** The ids of the media shown on the page, in the order they are shown */
  visibleMediaIDs(): string[]
}

const MediaSelectionContext = createContext<MediaSelectionState | null>(null)

/** The selection of the page, or null where photos can't be marked */
export const useMediaSelection = () => useContext(MediaSelectionContext)

/** Something that takes the keyboard: a form field, a dialog or the photo shown full screen */
const keyboardTaken = (event: KeyboardEvent) => {
  const target = event.target as HTMLElement | null
  if (
    target &&
    (target.isContentEditable ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  ) {
    return true
  }
  return !!document.querySelector('[role="dialog"], [data-present-view]')
}

type MediaSelectionProviderProps = {
  children: React.ReactNode
}

/**
 * Lets the user mark photos in every gallery inside it; put a SelectionBar
 * inside it for what can be done with them. Photos can only be marked by a
 * logged in user.
 */
export const MediaSelectionProvider = ({
  children,
}: MediaSelectionProviderProps) => {
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const anchor = useRef<string | null>(null)
  const root = useRef<HTMLDivElement>(null)

  const visibleMediaIDs = useCallback(() => {
    const elements =
      root.current?.querySelectorAll<HTMLElement>(
        '[data-media-gallery] [data-media-id]'
      ) ?? []
    const ids: string[] = []
    const seen = new Set<string>()
    elements.forEach(elm => {
      const id = elm.dataset.mediaId
      if (id && !seen.has(id)) {
        seen.add(id)
        ids.push(id)
      }
    })
    return ids
  }, [])

  const toggle = useCallback(
    (mediaID: string, range?: boolean) => {
      // read now: the update runs later, after the anchor moved on
      const from = range ? anchor.current : null
      const visible = from && from !== mediaID ? visibleMediaIDs() : []
      setSelected(current => {
        const next = new Set(current)
        const mark = !current.has(mediaID)

        let ids = [mediaID]
        if (from && visible.length > 0) {
          const start = visible.indexOf(from)
          const end = visible.indexOf(mediaID)
          if (start >= 0 && end >= 0) {
            ids = visible.slice(Math.min(start, end), Math.max(start, end) + 1)
          }
        }

        for (const id of ids) {
          if (mark) next.add(id)
          else next.delete(id)
        }
        return next
      })
      anchor.current = mediaID
    },
    [visibleMediaIDs]
  )

  const selectAll = useCallback(() => {
    setSelected(new Set(visibleMediaIDs()))
  }, [visibleMediaIDs])

  const clear = useCallback(() => {
    anchor.current = null
    setSelected(new Set())
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || keyboardTaken(event)) return

      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        event.key.toLowerCase() === 'a'
      ) {
        if (visibleMediaIDs().length === 0) return
        event.preventDefault()
        selectAll()
      } else if (event.key === 'Escape' && selected.size > 0) {
        clear()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [selected, selectAll, clear, visibleMediaIDs])

  const value = useMemo(
    () => ({ selected, toggle, selectAll, clear, visibleMediaIDs }),
    [selected, toggle, selectAll, clear, visibleMediaIDs]
  )

  if (!authToken()) return <>{children}</>

  return (
    <MediaSelectionContext.Provider value={value}>
      <PageMediaActionsProvider>
        <div ref={root}>{children}</div>
      </PageMediaActionsProvider>
    </MediaSelectionContext.Provider>
  )
}
