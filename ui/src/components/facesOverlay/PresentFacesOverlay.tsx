import React, { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@apollo/client'
import { MediaType } from '../../__generated__/globalTypes'
import { SIDEBAR_MEDIA_QUERY } from '../sidebar/MediaSidebar/MediaSidebar'
import {
  sidebarMediaQuery,
  sidebarMediaQueryVariables,
} from '../sidebar/MediaSidebar/__generated__/sidebarMediaQuery'
import { MediaGalleryFields } from '../photoGallery/__generated__/MediaGalleryFields'
import { tailwindClassNames } from '../../helpers/utils'
import { sidebarMediaQuery_media_faces } from '../sidebar/MediaSidebar/__generated__/sidebarMediaQuery'
import { setHighlightedFace, useHighlightedFace } from './faceHighlight'

/** Where a photo of this aspect sits in a frame it fits into (object-fit: contain) */
export const containedRect = (
  frameWidth: number,
  frameHeight: number,
  imageWidth: number,
  imageHeight: number
) => {
  if (!frameWidth || !frameHeight || !imageWidth || !imageHeight) return null
  const scale = Math.min(frameWidth / imageWidth, frameHeight / imageHeight)
  const width = imageWidth * scale
  const height = imageHeight * scale
  return {
    left: (frameWidth - width) / 2,
    top: (frameHeight - height) / 2,
    width,
    height,
  }
}

/** The entry of the face in the info panel's list of persons */
export const sidebarPersonElement = (faceID: string) =>
  document.querySelector(`[data-sidebar] [data-face-id="${faceID}"]`)

type PresentFacesOverlayProps = {
  faces: sidebarMediaQuery_media_faces[]
  imageWidth: number
  imageHeight: number
}

/**
 * The faces on the big photo with their names, while its info panel is open.
 * Pointing at one marks it in the panel's list too, and the other way round;
 * a click brings its entry in the list into view.
 */
const PresentFacesOverlay = ({
  faces,
  imageWidth,
  imageHeight,
}: PresentFacesOverlayProps) => {
  const { t } = useTranslation()
  const highlighted = useHighlightedFace()
  const frame = useRef<HTMLDivElement>(null)
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const element = frame.current
    if (!element) return
    const measure = () =>
      setFrameSize({
        width: element.clientWidth,
        height: element.clientHeight,
      })
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // nothing stays marked after leaving the photo
  useEffect(() => () => setHighlightedFace(null), [])

  const rect = containedRect(
    frameSize.width,
    frameSize.height,
    imageWidth,
    imageHeight
  )
  // a person added by hand has no place on the photo
  const placed = faces.filter(face => !face.manual)

  return (
    <div
      ref={frame}
      className="absolute inset-0 pointer-events-none z-[1]"
      data-testid="present-faces"
    >
      {rect &&
        placed.map(face => {
          const marked = highlighted === face.id
          const { minX, maxX, minY, maxY } = face.rectangle
          const name: string =
            face.faceGroup.label ??
            t('people_page.face_group.unlabeled', 'Unlabeled') ??
            ''
          return (
            <button
              key={face.id}
              type="button"
              data-testid="present-face"
              aria-label={name}
              className="absolute pointer-events-auto bg-transparent p-0 border-0"
              style={{
                left: rect.left + minX * rect.width,
                top: rect.top + minY * rect.height,
                width: (maxX - minX) * rect.width,
                height: (maxY - minY) * rect.height,
              }}
              onMouseEnter={() => setHighlightedFace(face.id)}
              onMouseLeave={() => setHighlightedFace(null)}
              onClick={event => {
                // not a tap on the photo, which toggles its controls
                event.stopPropagation()
                setHighlightedFace(face.id)
                sidebarPersonElement(face.id)?.scrollIntoView?.({
                  block: 'nearest',
                  behavior: 'smooth',
                })
              }}
            >
              <span
                className="absolute inset-0 rounded-[50%] transition-shadow"
                style={{
                  boxShadow: marked
                    ? '0 0 0 3px #2683ca, inset 0 0 2px 1px rgba(0, 0, 0, 0.4)'
                    : '0 0 0 2px rgba(255, 255, 255, 0.85), inset 0 0 2px 1px rgba(0, 0, 0, 0.3)',
                }}
              />
              <span
                className={tailwindClassNames(
                  'absolute left-1/2 top-full mt-1 -translate-x-1/2 transform whitespace-nowrap rounded px-1.5 py-0.5 text-xs text-white',
                  marked ? 'bg-[#2683ca]' : 'bg-black/60',
                  { italic: !face.faceGroup.label }
                )}
              >
                {name}
              </span>
            </button>
          )
        })}
    </div>
  )
}

/**
 * The faces of the photo presented, while its info panel is open: from the
 * same answer the panel loaded, so they come without a request of their own.
 */
export const PresentMediaFaces = ({ media }: { media: MediaGalleryFields }) => {
  const { data } = useQuery<sidebarMediaQuery, sidebarMediaQueryVariables>(
    SIDEBAR_MEDIA_QUERY,
    { variables: { id: media.id }, skip: media.type != MediaType.Photo }
  )
  const faces = data?.media.id == media.id ? data.media.faces : []
  if (faces.length == 0 || !media.thumbnail?.width || !media.thumbnail.height)
    return null
  return (
    <PresentFacesOverlay
      faces={faces}
      imageWidth={media.thumbnail.width}
      imageHeight={media.thumbnail.height}
    />
  )
}

export default PresentFacesOverlay
