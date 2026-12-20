import { gql, useQuery } from '@apollo/client'
import React, { useEffect, useReducer, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import PaginateLoader from '../../../components/PaginateLoader'
import MediaGallery from '../../../components/photoGallery/MediaGallery'
import { mediaGalleryReducer } from '../../../components/photoGallery/mediaGalleryReducer'
import useScrollPagination from '../../../hooks/useScrollPagination'
import FaceGroupTitle from './FaceGroupTitle'
import FaceSelectionGrid from './FaceSelectionGrid'
import {
  singleFaceGroup,
  singleFaceGroupVariables,
} from './__generated__/singleFaceGroup'

export const SINGLE_FACE_GROUP = gql`
  query singleFaceGroup($id: ID!, $limit: Int!, $offset: Int!) {
    faceGroup(id: $id) {
      id
      label
      pinned
      imageFaces(paginate: { limit: $limit, offset: $offset }) {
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

  const { data, error, loading, fetchMore, refetch } = useQuery<
    singleFaceGroup,
    singleFaceGroupVariables
  >(SINGLE_FACE_GROUP, {
    variables: {
      limit: 200,
      offset: 0,
      id: faceGroupID,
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
  const [selecting, setSelecting] = useState(false)
  // where to go when all faces were moved away and the person is deleted
  const [movedTo, setMovedTo] = useState<string | null>(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (selecting && data && data.faceGroup.imageFaces.length === 0) {
      setSelecting(false)
      navigate(movedTo ? `/people/${movedTo}` : '/people')
    }
  }, [data])

  if (error) {
    return <div>{error.message}</div>
  }

  return (
    <div ref={containerElem}>
      <FaceGroupTitle
        faceGroup={faceGroup}
        onSelectFaces={() => setSelecting(true)}
      />
      <div>
        {selecting && faceGroup ? (
          <FaceSelectionGrid
            faceGroupID={faceGroup.id}
            personName={
              faceGroup.label ??
              t('people_page.face_group.unlabeled_person', 'Unlabeled person')
            }
            imageFaces={faceGroup.imageFaces}
            onDone={() => setSelecting(false)}
            onMoved={faceGroupID => {
              setMovedTo(faceGroupID)
              refetch()
            }}
          />
        ) : (
          <MediaGallery
            loading={loading}
            dispatchMedia={dispatchMedia}
            mediaState={mediaState}
          />
        )}
        <PaginateLoader
          active={!finishedLoadingMore && !loading}
          text={t('general.loading.paginate.media', 'Loading more media')}
        />
      </div>
    </div>
  )
}

export default SingleFaceGroup
