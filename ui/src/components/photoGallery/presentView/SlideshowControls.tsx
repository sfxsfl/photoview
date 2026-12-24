import React from 'react'
import { useTranslation } from 'react-i18next'
import { tailwindClassNames } from '../../../helpers/utils'

export const SLIDESHOW_MIN_SECONDS = 1
export const SLIDESHOW_MAX_SECONDS = 10
export const SLIDESHOW_DEFAULT_SECONDS = 5
const STORAGE_KEY = 'slideshow-seconds'

/** The time per photo the user chose last, or the default of 5 seconds */
export const savedSlideshowSeconds = () => {
  const saved = parseInt(localStorage.getItem(STORAGE_KEY) ?? '')
  return saved >= SLIDESHOW_MIN_SECONDS && saved <= SLIDESHOW_MAX_SECONDS
    ? saved
    : SLIDESHOW_DEFAULT_SECONDS
}

export const saveSlideshowSeconds = (seconds: number) =>
  localStorage.setItem(STORAGE_KEY, `${seconds}`)

const RoundButton = ({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick(): void
  children: React.ReactNode
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    disabled={disabled}
    onClick={onClick}
    className="w-11 h-11 rounded-full flex items-center justify-center text-white hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-30 disabled:hover:bg-transparent"
  >
    {children}
  </button>
)

type SlideshowControlsProps = {
  playing: boolean
  seconds: number
  visible: boolean
  setPlaying(playing: boolean): void
  setSeconds(seconds: number): void
}

/**
 * Play or pause, and the time per photo between 1 and 10 seconds. Big enough
 * to tap on a phone; on a computer + and - change the time too.
 */
const SlideshowControls = ({
  playing,
  seconds,
  visible,
  setPlaying,
  setSeconds,
}: SlideshowControlsProps) => {
  const { t } = useTranslation()
  return (
    <div
      data-testid="slideshow-controls"
      data-slideshow-controls
      className={tailwindClassNames(
        'absolute z-[2] left-1/2 -translate-x-1/2 transform flex items-center gap-1 px-2 py-1 rounded-full bg-black/60 text-white select-none transition-opacity duration-300',
        { 'opacity-0 pointer-events-none': !visible }
      )}
      style={{ bottom: 'max(24px, env(safe-area-inset-bottom))' }}
    >
      <RoundButton
        label={t('slideshow.faster', 'Shorter (−1 second)')}
        disabled={seconds <= SLIDESHOW_MIN_SECONDS}
        onClick={() => setSeconds(seconds - 1)}
      >
        <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden>
          <path
            d="M5 12h14"
            stroke="white"
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        </svg>
      </RoundButton>
      <span
        className="min-w-[3.5em] text-center tabular-nums"
        data-testid="slideshow-seconds"
        aria-live="polite"
      >
        {t('slideshow.seconds', '{{seconds}} s', { seconds })}
      </span>
      <RoundButton
        label={t('slideshow.slower', 'Longer (+1 second)')}
        disabled={seconds >= SLIDESHOW_MAX_SECONDS}
        onClick={() => setSeconds(seconds + 1)}
      >
        <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden>
          <path
            d="M5 12h14M12 5v14"
            stroke="white"
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        </svg>
      </RoundButton>
      <div className="w-px h-6 bg-white/30 mx-1" />
      <RoundButton
        label={
          playing
            ? t('slideshow.pause', 'Pause (G)')
            : t('slideshow.play', 'Play slideshow (G)')
        }
        onClick={() => setPlaying(!playing)}
      >
        {playing ? (
          <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden>
            <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="white" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden>
            <path d="M7 4.5v15l12.5-7.5z" fill="white" />
          </svg>
        )}
      </RoundButton>
    </div>
  )
}

export default SlideshowControls
