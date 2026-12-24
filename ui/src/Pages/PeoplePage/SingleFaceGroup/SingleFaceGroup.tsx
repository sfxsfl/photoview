import { gql, useQuery } from '@apollo/client'
import React, { useEffect, useReducer, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import PaginateLoader from '../../../components/PaginateLoader'
import MediaGallery from '../../../components/photoGallery/MediaGallery'
import {
  mediaGalleryReducer,
  openPresentModeAction,
} from '../../../components/photoGallery/mediaGalleryReducer'
import useScrollPagination from '../../../hooks/useScrollPagination'
import FaceGroupTitle from './FaceGroupTitle'
import PhotoOrderControl from '../../../components/photoGallery/PhotoOrderControl'
import usePhotoOrderParams from '../../../components/photoGallery/usePhotoOrderParams'
import YearFilter from '../../../components/photoGallery/YearFilter'
import SlideshowButton from '../../../components/photoGallery/SlideshowButton'
import {
  singleFaceGroup,
  singleFaceGroupVariables,
} from './__generated__/singleFaceGroup'

export const SINGLE_FACE_GROUP = gql`
  query singleFaceGroup(
    $id: ID!
    $limit: Int!
    $offset: Int!
    $order: PhotoOrder
    $seed: Int
    $year: Int
  ) {
    faceGroup(id: $id) {
      id
      label
      pinned
      ownerGroupName
      years
      imageFaces(
        paginate: { limit: $limit, offset: $offset }
        order: $order
        seed: $seed
        year: $year
      ) {
        id
        rectangle {
          minX
          maxX
          minY
          maxY
        }
        media {
          id
          type
          date
          title
          blurhash
          thumbnail {
            url
            width
            height
          }
          highRes {
            url
          }
          favorite
        }
      }
    }
  }
`

type SingleFaceGroupProps = {
  faceGroupID: string
}

const SingleFaceGroup = ({ faceGroupID }: SingleFaceGroupProps) => {
  const { t } = useTranslation()
  const { order, seed, setOrder, year, setYear, reshuffle } =
    usePhotoOrderParams()

  const { data, error, loading, fetchMore, refetch } = useQuery<
    singleFaceGroup,
    singleFaceGroupVariables
  >(SINGLE_FACE_GROUP, {
    variables: {
      limit: 200,
      offset: 0,
      id: faceGroupID,
      order,
      seed,
      year,
    },
  })

  const [mediaState, dispatchMedia] = useReducer(mediaGalleryReducer, {
    presenting: false,
    activeIndex: -1,
    media: [],
  })

  const { containerElem, finished: finishedLoadingMore } =
    useScrollPagination<singleFaceGroup>({
      loading,
      fetchMore,
      data,
      getItems: data => data.faceGroup.imageFaces,
    })

  useEffect(() => {
    const media = data?.faceGroup.imageFaces.map(x => x.media) || []
    dispatchMedia({ type: 'replaceMedia', media })
  }, [data])

  const faceGroup = data?.faceGroup
  // photos the user marked, by media id
  const [selectedMedia, setSelectedMedia] = useState<Set<string>>(new Set())
  // set after faces left this person: where to go if it was the last of them
  const [movedTo, setMovedTo] = useState<string | null | undefined>(undefined)
  const navigate = useNavigate()

  useEffect(() => {
    if (
      movedTo !== undefined &&
      data &&
      data.faceGroup.imageFaces.length === 0
    ) {
      navigate(movedTo ? `/people/${movedTo}` : '/people')
    }
  }, [data])

  const selectedImageFaceIDs = (faceGroup?.imageFaces ?? [])
    .filter(face => selectedMedia.has(face.media.id))
    .map(face => face.id)

  const toggleMedia = (mediaID: string) => {
    const next = new Set(selectedMedia)
    if (next.has(mediaID)) next.delete(mediaID)
    else next.add(mediaID)
    setSelectedMedia(next)
  }

  if (error) {
    return <div>{error.message}</div>
  }

  return (
    <div ref={containerElem}>
      <FaceGroupTitle
        faceGroup={faceGroup}
        selectedImageFaceIDs={selectedImageFaceIDs}
        clearSelection={() => setSelectedMedia(new Set())}
        controls={
          <>
            <SlideshowButton
              disabled={!mediaState.media.length}
              onClick={() =>
                openPresentModeAction({
                  dispatchMedia,
                  activeIndex: 0,
                  slideshow: true,
                })
              }
            />
            <YearFilter
              years={faceGroup?.years ?? []}
              year={year}
              setYear={setYear}
            />
            <PhotoOrderControl
              order={order}
              setOrder={setOrder}
              reshuffle={reshuffle}
              showLabel={false}
            />
          </>
        }
        onFacesMoved={faceGroupID => {
          setMovedTo(faceGroupID)
          refetch()
        }}
      />
      <div>
        <MediaGallery
          loading={loading}
          dispatchMedia={dispatchMedia}
          mediaState={mediaState}
          selection={{ selected: selectedMedia, toggle: toggleMedia }}
        />
        <PaginateLoader
          active={!finishedLoadingMore && !loading}
          text={t('general.loading.paginate.media', 'Loading more media')}
        />
      </div>
    </div>
  )
}

export default SingleFaceGroup
