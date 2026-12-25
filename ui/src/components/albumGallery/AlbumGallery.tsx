import React, { useEffect, useReducer } from 'react'
import AlbumTitle from '../album/AlbumTitle'
import MediaGallery, {
  MEDIA_GALLERY_FRAGMENT,
} from '../photoGallery/MediaGallery'
import AlbumBoxes from './AlbumBoxes'
import { AlbumBoxAlbum } from './AlbumBox'
import AlbumFilter from '../album/AlbumFilter'
import SlideshowButton from '../photoGallery/SlideshowButton'
import {
  mediaGalleryReducer,
  openPresentModeAction,
  urlPresentModeSetupHook,
} from '../photoGallery/mediaGalleryReducer'
import { MediaOrdering, SetOrderingFn } from '../../hooks/useOrderingParams'
import { gql } from '@apollo/client'
import { AlbumGalleryFields } from './__generated__/AlbumGalleryFields'

export const ALBUM_GALLERY_FRAGMENT = gql`
  ${MEDIA_GALLERY_FRAGMENT}

  fragment AlbumGalleryFields on Album {
    id
    title
    subAlbums(order: { order_by: "title", order_direction: $orderDirection }) {
      id
      title
      thumbnail {
        id
        thumbnail {
          url
        }
      }
      mediaCount
      subAlbumCount
      updatedAt
    }
    media(
      paginate: { limit: $limit, offset: $offset }
      order: { order_by: $mediaOrderBy, order_direction: $orderDirection }
      onlyFavorites: $onlyFavorites
      seed: $seed
    ) {
      ...MediaGalleryFields
    }
  }
`

type AlbumGalleryProps = {
  // public share pages don't load the album counts of the list view
  album?: Omit<AlbumGalleryFields, 'subAlbums'> & { subAlbums: AlbumBoxAlbum[] }
  loading?: boolean
  customAlbumLink?(albumID: string): string
  showFilter?: boolean
  setOnlyFavorites?(favorites: boolean): void
  setOrdering?: SetOrderingFn
  ordering?: MediaOrdering
  onlyFavorites?: boolean
  onFavorite?(): void
}

const AlbumGallery = React.forwardRef(
  (
    {
      album,
      loading = false,
      customAlbumLink,
      showFilter = false,
      setOnlyFavorites,
      setOrdering,
      ordering,
      onlyFavorites = false,
    }: AlbumGalleryProps,
    ref: React.ForwardedRef<HTMLDivElement>
  ) => {
    const [mediaState, dispatchMedia] = useReducer(mediaGalleryReducer, {
      presenting: false,
      activeIndex: -1,
      media: album?.media || [],
    })

    useEffect(() => {
      dispatchMedia({ type: 'replaceMedia', media: album?.media || [] })
    }, [album?.media])

    urlPresentModeSetupHook({
      dispatchMedia,
      openPresentMode: event => {
        dispatchMedia({
          type: 'openPresentMode',
          activeIndex: event.state.activeIndex,
        })
      },
    })

    const slideshowButton = (
      <SlideshowButton
        disabled={mediaState.media.length === 0}
        onClick={() =>
          openPresentModeAction({
            dispatchMedia,
            activeIndex: 0,
            slideshow: true,
          })
        }
      />
    )

    let subAlbumElement = null
    if (album) {
      if (album.subAlbums.length > 0) {
        subAlbumElement = (
          <AlbumBoxes
            albums={album.subAlbums}
            getCustomLink={customAlbumLink}
          />
        )
      }
    } else {
      subAlbumElement = <AlbumBoxes />
    }

    return (
      <div ref={ref}>
        {showFilter ? (
          <AlbumFilter
            onlyFavorites={onlyFavorites}
            setOnlyFavorites={setOnlyFavorites}
            setOrdering={setOrdering}
            ordering={ordering}
          >
            {slideshowButton}
          </AlbumFilter>
        ) : (
          mediaState.media.length > 0 && (
            <div className="mb-4">{slideshowButton}</div>
          )
        )}
        <AlbumTitle album={album} disableLink />
        {subAlbumElement}
        <MediaGallery
          loading={loading}
          mediaState={mediaState}
          dispatchMedia={dispatchMedia}
        />
      </div>
    )
  }
)

export default AlbumGallery
