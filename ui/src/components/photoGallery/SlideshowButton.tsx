import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMediaSelection } from './mediaSelection/MediaSelectionContext'
import SelectionSlideshow from './mediaSelection/SelectionSlideshow'

/** Asks the browser for fullscreen; phones that can't (iPhone) keep the page. */
export const enterFullscreen = () => {
  const element = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => void
  }
  try {
    if (element.requestFullscreen) {
      element.requestFullscreen().catch(() => undefined)
    } else {
      element.webkitRequestFullscreen?.()
    }
  } catch {
    // not allowed: the slideshow runs in the page instead
  }
}

type SlideshowButtonProps = {
  onClick(): void
  disabled?: boolean
}

/**
 * The green play button that starts a slideshow of the photos, or of only
 * the marked ones while photos are marked.
 */
const SlideshowButton = ({ onClick, disabled }: SlideshowButtonProps) => {
  const { t } = useTranslation()
  const selection = useMediaSelection()
  // the marked photos playing, in the order they are shown
  const [playing, setPlaying] = useState<string[] | null>(null)

  const marked = selection?.selected.size ?? 0
  const label =
    marked > 0
      ? t(
          'slideshow.start_selection',
          'Play slideshow of the {{count}} marked photos',
          {
            count: marked,
          }
        )
      : t('slideshow.start', 'Play slideshow')

  return (
    <>
      <button
        type="button"
        data-testid="slideshow-start"
        aria-label={label}
        title={label}
        disabled={disabled && marked === 0}
        onClick={() => {
          // fullscreen needs the click itself, not a later effect
          enterFullscreen()
          if (selection && marked > 0) {
            const visible = selection.visibleMediaIDs()
            setPlaying([
              ...visible.filter(id => selection.selected.has(id)),
              ...[...selection.selected].filter(id => !visible.includes(id)),
            ])
          } else onClick()
        }}
        className="inline-flex items-center justify-center min-w-[3rem] px-2 h-[30px] rounded-lg border border-[#1b6e30] bg-gradient-to-b from-[#45b863] to-[#1f8a3c] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_1px_2px_rgba(0,0,0,0.25)] hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-green-400 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden>
          <path d="M7 4.5v15l12.5-7.5z" fill="white" />
        </svg>
        {marked > 0 && (
          <span
            className="ml-1 text-xs font-semibold text-white"
            data-testid="slideshow-marked-count"
          >
            {marked}
          </span>
        )}
      </button>
      {playing && (
        <SelectionSlideshow
          mediaIDs={playing}
          onClose={() => setPlaying(null)}
        />
      )}
    </>
  )
}

export default SlideshowButton
