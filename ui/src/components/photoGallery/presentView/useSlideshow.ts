import React, { useEffect, useRef, useState } from 'react'
import { MediaType } from '../../../__generated__/globalTypes'
import { GalleryAction } from '../mediaGalleryReducer'
import {
  savedSlideshowSeconds,
  saveSlideshowSeconds,
  SLIDESHOW_MAX_SECONDS,
  SLIDESHOW_MIN_SECONDS,
} from './SlideshowControls'
import { enterFullscreen } from '../SlideshowButton'

// a gallery of videos only would otherwise skip forever
const MAX_SKIPPED_VIDEOS = 500

type WakeLock = { release(): Promise<void> }

/**
 * Shows the next photo every few seconds while playing. Videos are skipped.
 * It stops at the end of a gallery that does not wrap around, and keeps the
 * screen of a phone on meanwhile. Leaving fullscreen, e.g. with Escape, which
 * the browser keeps to itself, ends the slideshow.
 */
const useSlideshow = ({
  start,
  activeMedia,
  dispatchMedia,
  onFullscreenLeft,
}: {
  start: boolean
  activeMedia: { id: string; type: MediaType }
  dispatchMedia: React.Dispatch<GalleryAction>
  onFullscreenLeft(): void
}) => {
  // the controls stay once a slideshow has started in this viewer
  const [active, setActive] = useState(start)
  const [playing, setPlaying] = useState(start)
  const [seconds, setSecondsState] = useState(savedSlideshowSeconds)
  const [tick, setTick] = useState(0)
  const advancedFrom = useRef<string | null>(null)
  const skipped = useRef(0)

  const setSeconds = (value: number) => {
    const next = Math.max(
      SLIDESHOW_MIN_SECONDS,
      Math.min(SLIDESHOW_MAX_SECONDS, value)
    )
    setSecondsState(next)
    saveSlideshowSeconds(next)
  }

  useEffect(() => {
    if (!playing) {
      advancedFrom.current = null
      return
    }
    if (advancedFrom.current === activeMedia.id) {
      // asked for the next photo, but there is none
      advancedFrom.current = null
      setPlaying(false)
      return
    }
    advancedFrom.current = null

    const advance = () => {
      advancedFrom.current = activeMedia.id
      dispatchMedia({ type: 'nextImage' })
      setTick(tick => tick + 1)
    }

    if (activeMedia.type === MediaType.Video) {
      skipped.current += 1
      if (skipped.current > MAX_SKIPPED_VIDEOS) {
        setPlaying(false)
        return
      }
      advance()
      return
    }
    skipped.current = 0

    const timer = setTimeout(advance, seconds * 1000)
    return () => clearTimeout(timer)
  }, [playing, activeMedia.id, seconds, tick])

  const leftFullscreen = useRef(onFullscreenLeft)
  leftFullscreen.current = onFullscreenLeft
  useEffect(() => {
    let wasFullscreen = !!document.fullscreenElement
    const onChange = () => {
      if (document.fullscreenElement) {
        wasFullscreen = true
      } else if (wasFullscreen) {
        wasFullscreen = false
        setPlaying(false)
        leftFullscreen.current()
      }
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  // keep a phone's screen on while playing, where the browser allows it
  useEffect(() => {
    if (!playing) return
    const wakeLock = (
      navigator as Navigator & {
        wakeLock?: { request(type: 'screen'): Promise<WakeLock> }
      }
    ).wakeLock
    let lock: WakeLock | null = null
    let cancelled = false
    wakeLock
      ?.request('screen')
      .then(l => {
        if (cancelled) l.release().catch(() => undefined)
        else lock = l
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
      lock?.release().catch(() => undefined)
    }
  }, [playing])

  // leave fullscreen with the viewer
  useEffect(
    () => () => {
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => undefined)
      }
    },
    []
  )

  /** starts or resumes it in fullscreen, e.g. from a photo opened by a click */
  const begin = () => {
    // fullscreen needs the click or key press itself, not a later effect
    if (!document.fullscreenElement) enterFullscreen()
    setActive(true)
    setPlaying(true)
  }

  return { active, playing, setPlaying, begin, seconds, setSeconds }
}

export default useSlideshow
