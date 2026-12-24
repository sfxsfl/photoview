import React, { useRef, useEffect, useReducer } from 'react'
import { useQuery, gql } from '@apollo/client'
import TimelineGroupDate from './TimelineGroupDate'
import PresentView from '../photoGallery/presentView/PresentView'
import SlideshowButton from '../photoGallery/SlideshowButton'
import { openPresentModeAction } from '../photoGallery/mediaGalleryReducer'
import useURLParameters from '../../hooks/useURLParameters'
import useScrollPagination from '../../hooks/useScrollPagination'
import PaginateLoader from '../PaginateLoader'
import { useTranslation } from 'react-i18next'
import {
  myTimeline,
  myTimelineVariables,
  myTimeline_myTimeline,
} from './__generated__/myTimeline'
import {
  getActiveTimelineImage as getActiveTimelineMedia,
  timelineGalleryReducer,
  openTimelinePresentMode,
} from './timelineGalleryReducer'
import { urlPresentModeSetupHook } from '../photoGallery/mediaGalleryReducer'
import TimelineFilters from './TimelineFilters'
import MediaGallery from '../photoGallery/MediaGallery'
import { mediaGalleryReducer } from '../photoGallery/mediaGalleryReducer'
import PhotoOrderControl, { newSeed } from '../photoGallery/PhotoOrderControl'
import { PhotoOrder } from '../../__generated__/globalTypes'

export const MY_TIMELINE_QUERY = gql`
  query myTimeline(
    $onlyFavorites: Boolean
    $limit: Int
    $offset: Int
    $fromDate: Time
    $order: PhotoOrder
    $seed: Int
  ) {
    myTimeline(
      onlyFavorites: $onlyFavorites
      fromDate: $fromDate
      order: $order
      seed: $seed
      paginate: { limit: $limit, offset: $offset }
    ) {
      id
      title
      type
      blurhash
      thumbnail {
        url
        width
        height
      }
      highRes {
        url
        width
        height
      }
      videoWeb {
        url
      }
      favorite
      album {
        id
        title
      }
      date
    }
  }
`

export type TimelineGroup = {
  date: string
  albums: TimelineGroupAlbum[]
}

export type TimelineGroupAlbum = {
  id: string
  title: string
  media: myTimeline_myTimeline[]
}

const TimelineGallery = () => {
  const { t } = useTranslation()

  const { getParam, setParam, setParams } = useURLParameters()

  const onlyFavorites = getParam('favorites') == '1' ? true : false
  const setOnlyFavorites = (favorites: boolean) =>
    setParam('favorites', favorites ? '1' : null)

  const orderParam = getParam('order')
  const order =
    orderParam == 'oldest'
      ? PhotoOrder.OLDEST_FIRST
      : orderParam == 'random'
      ? PhotoOrder.RANDOM
      : PhotoOrder.NEWEST_FIRST
  const seed = parseInt(getParam('seed') ?? '') || 1
  const setOrder = (value: PhotoOrder) =>
    setParams([
      {
        key: 'order',
        value:
          value == PhotoOrder.OLDEST_FIRST
            ? 'oldest'
            : value == PhotoOrder.RANDOM
            ? 'random'
            : null,
      },
      {
        key: 'seed',
        value: value == PhotoOrder.RANDOM ? `${newSeed()}` : null,
      },
    ])
  const reshuffle = () => setParam('seed', `${newSeed()}`)

  // the year filter counts back from today, so it goes with the newest first
  const filterDate = order == PhotoOrder.NEWEST_FIRST ? getParam('date') : null
  const setFilterDate = (x: string) => setParam('date', x)

  const favoritesNeedsRefresh = useRef(false)

  const [mediaState, dispatchMedia] = useReducer(timelineGalleryReducer, {
    presenting: false,
    timelineGroups: [],
    activeIndex: {
      date: -1,
      album: -1,
      media: -1,
    },
  })

  const { data, error, loading, refetch, fetchMore } = useQuery<
    myTimeline,
    myTimelineVariables
  >(MY_TIMELINE_QUERY, {
    variables: {
      onlyFavorites,
      fromDate: filterDate
        ? `${parseInt(filterDate) + 1}-01-01T00:00:00Z`
        : undefined,
      order,
      seed,
      offset: 0,
      limit: 200,
    },
  })

  // random order: one flat gallery, as days and albums are mixed up anyway
  const [randomState, dispatchRandom] = useReducer(mediaGalleryReducer, {
    presenting: false,
    activeIndex: -1,
    media: [],
  })

  const { containerElem, finished: finishedLoadingMore } =
    useScrollPagination<myTimeline>({
      loading,
      fetchMore,
      data,
      getItems: data => data.myTimeline,
    })

  useEffect(() => {
    if (order == PhotoOrder.RANDOM) {
      dispatchRandom({ type: 'replaceMedia', media: data?.myTimeline || [] })
    } else {
      dispatchMedia({
        type: 'replaceTimelineGroups',
        timeline: data?.myTimeline || [],
      })
    }
  }, [data, order])

  urlPresentModeSetupHook({
    dispatchMedia,
    openPresentMode: _event => {
      dispatchMedia({
        type: 'openPresentMode',
        activeIndex: mediaState.activeIndex,
      })
    },
  })

  useEffect(() => {
    favoritesNeedsRefresh.current = false
    refetch({
      onlyFavorites: onlyFavorites,
    })
  }, [onlyFavorites])

  if (error) {
    return <div>{error.message}</div>
  }

  const timelineGroups = mediaState.timelineGroups.map((_, i) => (
    <TimelineGroupDate
      key={i}
      groupIndex={i}
      mediaState={mediaState}
      dispatchMedia={dispatchMedia}
    />
  ))

  return (
    <div className="overflow-x-hidden">
      <TimelineFilters
        onlyFavorites={onlyFavorites}
        setOnlyFavorites={setOnlyFavorites}
        filterDate={filterDate}
        setFilterDate={setFilterDate}
        showDateFilter={order == PhotoOrder.NEWEST_FIRST}
        orderControl={
          <>
            <SlideshowButton
              disabled={!data?.myTimeline.length}
              onClick={() =>
                order == PhotoOrder.RANDOM
                  ? openPresentModeAction({
                      dispatchMedia: dispatchRandom,
                      activeIndex: 0,
                      slideshow: true,
                    })
                  : openTimelinePresentMode({
                      dispatchMedia,
                      activeIndex: { date: 0, album: 0, media: 0 },
                      slideshow: true,
                    })
              }
            />
            <PhotoOrderControl
              order={order}
              setOrder={setOrder}
              reshuffle={reshuffle}
            />
          </>
        }
      />
      {order == PhotoOrder.RANDOM ? (
        <div ref={containerElem}>
          <MediaGallery
            loading={loading}
            mediaState={randomState}
            dispatchMedia={dispatchRandom}
          />
        </div>
      ) : (
        <div className="-mx-3 flex flex-wrap" ref={containerElem}>
          {timelineGroups}
        </div>
      )}
      <PaginateLoader
        active={!finishedLoadingMore && !loading}
        text={t('general.loading.paginate.media', 'Loading more media')}
      />
      {order != PhotoOrder.RANDOM && mediaState.presenting && (
        <PresentView
          activeMedia={getActiveTimelineMedia({ mediaState })!}
          dispatchMedia={dispatchMedia}
          slideshow={mediaState.slideshow}
        />
      )}
    </div>
  )
}

export default TimelineGallery
