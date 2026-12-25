import React, { useEffect, useReducer } from 'react'
import { gql, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router-dom'
import Layout from '../../components/layout/Layout'
import PaginateLoader from '../../components/PaginateLoader'
import MediaGallery, {
  MEDIA_GALLERY_FRAGMENT,
} from '../../components/photoGallery/MediaGallery'
import {
  mediaGalleryReducer,
  openPresentModeAction,
} from '../../components/photoGallery/mediaGalleryReducer'
import SlideshowButton from '../../components/photoGallery/SlideshowButton'
import useScrollPagination from '../../hooks/useScrollPagination'
import {
  mediaWithTag,
  mediaWithTagVariables,
} from '../../components/tags/__generated__/mediaWithTag'

export const MEDIA_WITH_TAG_QUERY = gql`
  ${MEDIA_GALLERY_FRAGMENT}

  query mediaWithTag($tag: String!, $limit: Int!, $offset: Int!) {
    mediaWithTag(tag: $tag, paginate: { limit: $limit, offset: $offset }) {
      ...MediaGalleryFields
    }
  }
`

/** The photos and videos with a tag, e.g. all of "Griechenland" */
const TagPage = () => {
  const { t } = useTranslation()
  const { name = '' } = useParams()

  const { data, loading, error, fetchMore } = useQuery<
    mediaWithTag,
    mediaWithTagVariables
  >(MEDIA_WITH_TAG_QUERY, {
    variables: { tag: name, limit: 200, offset: 0 },
  })

  const [mediaState, dispatchMedia] = useReducer(mediaGalleryReducer, {
    presenting: false,
    activeIndex: -1,
    media: [],
  })

  useEffect(() => {
    dispatchMedia({ type: 'replaceMedia', media: data?.mediaWithTag ?? [] })
  }, [data])

  const { containerElem, finished } = useScrollPagination<mediaWithTag>({
    loading,
    fetchMore,
    data,
    getItems: data => data.mediaWithTag,
  })

  return (
    <Layout title={name}>
      <div ref={containerElem}>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {t('tags.page.kind', 'Tag')}
        </p>
        <div className="flex items-center gap-4 mb-4">
          <h1 className="text-2xl font-semibold" data-testid="tag-page-title">
            {name}
          </h1>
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
        </div>
        {error && <div>{error.message}</div>}
        <MediaGallery
          loading={loading}
          mediaState={mediaState}
          dispatchMedia={dispatchMedia}
        />
        {data && !loading && data.mediaWithTag.length === 0 && (
          <p className="text-gray-600 dark:text-gray-400">
            {t('tags.page.empty', 'No photos have this tag.')}
          </p>
        )}
        <PaginateLoader
          active={!finished && !loading}
          text={t('general.loading.paginate.media', 'Loading more media')}
        />
      </div>
    </Layout>
  )
}

export default TagPage
