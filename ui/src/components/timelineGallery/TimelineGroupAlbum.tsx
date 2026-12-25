import React, { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { MediaThumbnail } from '../photoGallery/MediaThumbnail'
import { PhotoFiller } from '../photoGallery/MediaGallery'
import {
  toggleFavoriteAction,
  useMarkFavoriteMutation,
} from '../photoGallery/photoGalleryMutations'
import MediaSidebar from '../sidebar/MediaSidebar/MediaSidebar'
import { SidebarContext } from '../sidebar/Sidebar'
import { useMediaSelection } from '../photoGallery/mediaSelection/MediaSelectionContext'
import {
  getActiveTimelineImage,
  openTimelinePresentMode,
  TimelineGalleryAction,
  TimelineGalleryState,
} from './timelineGalleryReducer'

type TimelineGroupAlbumProps = {
  dateIndex: number
  albumIndex: number
  mediaState: TimelineGalleryState
  dispatchMedia: React.Dispatch<TimelineGalleryAction>
}

const TimelineGroupAlbum = ({
  dateIndex,
  albumIndex,
  mediaState,
  dispatchMedia,
}: TimelineGroupAlbumProps) => {
  const {
    media,
    title: albumTitle,
    id: albumID,
  } = mediaState.timelineGroups[dateIndex].albums[albumIndex]

  const [markFavorite] = useMarkFavoriteMutation()

  const { updateSidebar } = useContext(SidebarContext)
  const { t } = useTranslation()
  const selection = useMediaSelection()

  const mediaElms = media.map((media, index) => (
    <MediaThumbnail
      key={media.id}
      media={media}
      selectImage={() => {
        dispatchMedia({
          type: 'selectImage',
          index: {
            album: albumIndex,
            date: dateIndex,
            media: index,
          },
        })
        updateSidebar(<MediaSidebar media={media} />)
      }}
      clickPresent={() => {
        openTimelinePresentMode({
          dispatchMedia,
          activeIndex: {
            album: albumIndex,
            date: dateIndex,
            media: index,
          },
        })
      }}
      clickFavorite={() => {
        toggleFavoriteAction({
          media,
          markFavorite,
        })
      }}
      active={media.id === getActiveTimelineImage({ mediaState })?.id}
      check={
        selection
          ? {
              checked: selection.selected.has(media.id),
              checking: selection.selected.size > 0,
              label: t('photo_gallery.select_photo', 'Select photo'),
              toggle: range => selection.toggle(media.id, range),
            }
          : undefined
      }
    />
  ))

  return (
    <div className="mx-2">
      <Link to={`/album/${albumID}`} className="hover:underline">
        <span className="text-sm text-gray-600 dark:text-gray-400">
          {albumTitle}
        </span>
      </Link>
      <div
        className="flex flex-wrap items-center relative -mx-1 overflow-hidden"
        data-media-gallery
      >
        {mediaElms}
        <PhotoFiller />
      </div>
    </div>
  )
}

export default TimelineGroupAlbum
