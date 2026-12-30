import React, { useContext, useEffect, useRef, useState } from 'react'
import styled, { createGlobalStyle, keyframes } from 'styled-components'
import useSlideshow from './useSlideshow'
import SlideshowControls from './SlideshowControls'
import PresentNavigationOverlay from './PresentNavigationOverlay'
import PresentMedia from './PresentMedia'
import { closePresentModeAction, GalleryAction } from '../mediaGalleryReducer'
import { MediaGalleryFields } from '../__generated__/MediaGalleryFields'
import { SidebarContext } from '../../sidebar/Sidebar'
import MediaSidebar from '../../sidebar/MediaSidebar/MediaSidebar'
import { PresentMediaFaces } from '../../facesOverlay/PresentFacesOverlay'

const StyledContainer = styled.div<{ $besidePanel: boolean }>`
  position: fixed;
  width: 100vw;
  height: 100vh;
  /* the visible height: on a phone 100vh reaches under the browser's bars */
  height: 100dvh;
  background-color: black;
  color: white;
  top: 0;
  left: 0;
  z-index: 100;
  overscroll-behavior: none;

  /* With the info panel pinned, a wide screen gives the photo and its
     controls the space beside the panel instead of hiding part of both under
     it - the same as a pinned sidebar on the album and timeline pages. The
     420px is the sidebar's width at this breakpoint (lg:w-[420px]). */
  @media (min-width: 1024px) {
    ${({ $besidePanel }) => ($besidePanel ? 'width: calc(100vw - 420px);' : '')}
  }
`

// Locks scrolling on the page behind the fullscreen viewer. Scoped to
// html/body rather than every element, so panels rendered on top of the
// viewer (e.g. the media info sidebar) can still scroll their own content.
const PreventScroll = createGlobalStyle`
  html, body {
    overflow: hidden !important;
  }

  /* The media info panel is the shared sidebar, which normally sits at z-40 -
     below this fullscreen view at z-100, so opening it from here changed its
     state without ever showing it. Lifting it only while the viewer is mounted
     leaves its stacking everywhere else exactly as it was. */
  [data-sidebar] {
    z-index: 110 !important;
  }

  /* Dialogs opened from the info panel, e.g. "Who is it?", above both */
  [data-modal] {
    z-index: 120 !important;
  }

  /* On a phone the panel covers the whole viewer instead of leaving a strip
     at the top where the viewer's own buttons were cut off; its header with
     the close button stays at the top. */
  @media (max-width: 1023px) {
    [data-sidebar] {
      top: 0 !important;
    }
  }
`

const progress = keyframes`
  from { width: 0; }
  to { width: 100%; }
`

/** How long the current photo still shows during a slideshow */
const SlideshowProgress = styled.div<{ $seconds: number }>`
  position: absolute;
  left: 0;
  bottom: 0;
  height: 3px;
  z-index: 2;
  background: rgba(255, 255, 255, 0.6);
  animation: ${progress} ${({ $seconds }) => $seconds}s linear forwards;
`

/** The year the photo was taken, during a slideshow, bottom right */
const SlideshowYear = styled.div`
  position: absolute;
  right: max(24px, env(safe-area-inset-right));
  bottom: max(24px, env(safe-area-inset-bottom));
  z-index: 2;
  pointer-events: none;
  font-size: 2rem;
  font-weight: 600;
  line-height: 1;
  color: white;
  opacity: 0.85;
  text-shadow: 0 0 6px rgba(0, 0, 0, 0.9), 0 0 2px rgba(0, 0, 0, 0.9);
  font-variant-numeric: tabular-nums;
`

/** The year of the date the photo was taken, from its EXIF data when it has some */
export const mediaYear = (date: string | null | undefined) => {
  if (!date) return null
  const year = new Date(date).getFullYear()
  return Number.isNaN(year) ? null : year
}

// the slideshow controls hide after this long without moving the mouse
const CONTROLS_HIDE_MS = 2500

/**
 * Brings the gallery's thumbnail of a photo into view, so after a viewer or a
 * slideshow of hundreds of photos the user goes on from the last one shown
 * instead of searching for it. It is marked as the active one already.
 */
export const scrollToMediaThumbnail = (mediaId: string) => {
  const thumbnail = document.querySelector(`[data-media-id="${mediaId}"]`)
  if (!thumbnail) return
  const rect = thumbnail.getBoundingClientRect()
  // already in full view below the sticky header: leave the page where it is
  const headerSpace = 120
  if (rect.top >= headerSpace && rect.bottom <= window.innerHeight) return
  thumbnail.scrollIntoView?.({ block: 'center' })
}

type PresentViewProps = {
  className?: string
  imageLoaded?(): void
  activeMedia: MediaGalleryFields
  dispatchMedia: React.Dispatch<GalleryAction>
  disableSaveCloseInHistory?: boolean
  /** start playing a slideshow */
  slideshow?: boolean
}

const PresentView = ({
  className,
  imageLoaded,
  activeMedia,
  dispatchMedia,
  disableSaveCloseInHistory,
  slideshow: startSlideshow = false,
}: PresentViewProps) => {
  const close = () => {
    if (disableSaveCloseInHistory === true) {
      dispatchMedia({ type: 'closePresentMode' })
    } else {
      closePresentModeAction({ dispatchMedia })
    }
  }

  const slideshow = useSlideshow({
    start: startSlideshow,
    activeMedia,
    dispatchMedia,
    onFullscreenLeft: close,
  })
  const [controlsShown, setControlsShown] = useState(true)

  // The page goes back to the thumbnail of the photo shown last. The browser
  // would otherwise put it back where it was when the viewer opened, when the
  // history entry the viewer pushed is popped again on closing.
  const lastMediaId = useRef(activeMedia.id)
  lastMediaId.current = activeMedia.id
  useEffect(() => {
    const restoration = history.scrollRestoration
    history.scrollRestoration = 'manual'
    return () => {
      const id = lastMediaId.current
      const scroll = () => scrollToMediaThumbnail(id)
      // once the gallery is laid out again without the viewer, and again
      // when leaving fullscreen has given the window its own size back
      setTimeout(scroll, 0)
      window.addEventListener('resize', scroll)
      setTimeout(() => {
        window.removeEventListener('resize', scroll)
        history.scrollRestoration = restoration
      }, 1000)
    }
  }, [])
  const hideControlsTimer = useRef<ReturnType<typeof setTimeout>>()

  const showControls = () => {
    setControlsShown(true)
    clearTimeout(hideControlsTimer.current)
    hideControlsTimer.current = setTimeout(
      () => setControlsShown(false),
      CONTROLS_HIDE_MS
    )
  }

  useEffect(() => {
    showControls()
    return () => clearTimeout(hideControlsTimer.current)
  }, [slideshow.playing])

  const {
    updateSidebar,
    setPinned,
    pinned,
    content: sidebarContent,
  } = useContext(SidebarContext)
  const [infoOpen, setInfoOpen] = useState(false)

  // Read by the unmount cleanup below, which would otherwise only ever see the
  // value infoOpen had on the first render.
  const infoOpenRef = useRef(false)
  useEffect(() => {
    infoOpenRef.current = infoOpen
  }, [infoOpen])

  const infoShown = infoOpen && sidebarContent != null

  useEffect(
    () => () => {
      // Leaving the viewer with the info panel open would otherwise leave it
      // behind over the gallery, still describing the last presented photo. A
      // sidebar the user opened before presenting is theirs and stays open.
      if (infoOpenRef.current) {
        updateSidebar(null)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  useEffect(() => {
    // The sidebar was closed some other way (e.g. its own close button),
    // so navigating to another image shouldn't reopen it.
    if (sidebarContent === null) {
      setInfoOpen(false)
    }
  }, [sidebarContent])

  useEffect(() => {
    // Keep an already-open info panel in sync with the active image - it
    // was built from activeMedia at the moment the panel was opened, and
    // otherwise keeps showing that same image after navigating away.
    if (infoOpen) {
      updateSidebar(<MediaSidebar media={activeMedia} hidePreview />)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMedia])

  useEffect(() => {
    const keyDownEvent = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        // leave browser shortcuts alone
      } else if (e.key == 'g' || e.key == 'G') {
        // G for go: starts the slideshow from the photo shown, or resumes it
        showControls()
        if (slideshow.playing) slideshow.setPlaying(false)
        else slideshow.begin()
        return
      }

      if (slideshow.active) {
        showControls()
        if (e.key == '+' || e.key == 'Add') {
          slideshow.setSeconds(slideshow.seconds + 1)
          return
        }
        if (e.key == '-' || e.key == 'Subtract') {
          slideshow.setSeconds(slideshow.seconds - 1)
          return
        }
        if (e.key == ' ') {
          e.preventDefault()
          slideshow.setPlaying(!slideshow.playing)
          return
        }
        // any other key stops the slideshow, and still does its usual job
        if (slideshow.playing) slideshow.setPlaying(false)
      }

      if (e.key == 'ArrowRight') {
        e.stopPropagation()
        dispatchMedia({ type: 'nextImage' })
      }

      if (e.key == 'ArrowLeft') {
        e.stopPropagation()
        dispatchMedia({ type: 'previousImage' })
      }

      if (e.key == 'Escape') {
        e.stopPropagation()

        if (disableSaveCloseInHistory === true) {
          dispatchMedia({ type: 'closePresentMode' })
        } else {
          closePresentModeAction({ dispatchMedia })
        }
      }
    }

    document.addEventListener('keydown', keyDownEvent)

    return function cleanup() {
      document.removeEventListener('keydown', keyDownEvent)
    }
  })

  return (
    <StyledContainer
      className={className}
      data-present-view
      $besidePanel={infoOpen && pinned && sidebarContent != null}
      onPointerDown={event => {
        showControls()
        if (!slideshow.active) return
        // a tap or click stops it, except on its own controls
        const onControls = (event.target as Element).closest?.(
          '[data-slideshow-controls]'
        )
        if (slideshow.playing && !onControls) slideshow.setPlaying(false)
      }}
      onMouseMove={showControls}
    >
      <PreventScroll />
      <SlideshowControls
        playing={slideshow.playing}
        seconds={slideshow.seconds}
        // a paused slideshow keeps them; a photo opened by a click shows them
        // like its other controls, on moving the mouse or a tap
        visible={controlsShown || (slideshow.active && !slideshow.playing)}
        setPlaying={playing =>
          playing ? slideshow.begin() : slideshow.setPlaying(false)
        }
        setSeconds={slideshow.setSeconds}
      />
      {slideshow.playing && (
        <SlideshowProgress
          key={`${activeMedia.id}-${slideshow.seconds}`}
          $seconds={slideshow.seconds}
          data-testid="slideshow-progress"
        />
      )}
      {slideshow.active && mediaYear(activeMedia.date) != null && (
        <SlideshowYear data-testid="slideshow-year">
          {mediaYear(activeMedia.date)}
        </SlideshowYear>
      )}
      <PresentNavigationOverlay
        dispatchMedia={dispatchMedia}
        disableSaveCloseInHistory={disableSaveCloseInHistory}
        onInfoClick={() => {
          setInfoOpen(true)
          updateSidebar(<MediaSidebar media={activeMedia} hidePreview />)
          // Pinned, so a wide screen lays the panel out beside the photo.
          // Unpinning it drops back to the panel overlaying the photo, and on
          // a phone, where pinning has no layout of its own, it overlays
          // either way.
          setPinned(true)
        }}
      >
        <PresentMedia media={activeMedia} imageLoaded={imageLoaded} />
        {infoShown && <PresentMediaFaces media={activeMedia} />}
      </PresentNavigationOverlay>
    </StyledContainer>
  )
}

export default PresentView
