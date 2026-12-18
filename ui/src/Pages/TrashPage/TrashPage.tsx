import React, { useEffect, useReducer } from 'react'
import { gql, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import Layout from '../../components/layout/Layout'
import MediaGallery, {
  MEDIA_GALLERY_FRAGMENT,
} from '../../components/photoGallery/MediaGallery'
import {
  mediaGalleryReducer,
  urlPresentModeSetupHook,
} from '../../components/photoGallery/mediaGalleryReducer'
import { useIsAdmin } from '../../components/routes/AuthorizedRoute'
import { myTrashedMedia } from './__generated__/myTrashedMedia'

export const TRASHED_MEDIA_QUERY = gql`
  ${MEDIA_GALLERY_FRAGMENT}

  query myTrashedMedia {
    myTrashedMedia(order: { order_by: "date_shot", order_direction: DESC }) {
      ...MediaGalleryFields
    }
  }
`

const TrashGallery = () => {
  const { t } = useTranslation()
  const { data, loading, error } = useQuery<myTrashedMedia>(
    TRASHED_MEDIA_QUERY,
    { fetchPolicy: 'cache-and-network' }
  )

  const [mediaState, dispatchMedia] = useReducer(mediaGalleryReducer, {
    presenting: false,
    activeIndex: -1,
    media: [],
  })

  useEffect(() => {
    dispatchMedia({ type: 'replaceMedia', media: data?.myTrashedMedia ?? [] })
  }, [data?.myTrashedMedia])

  urlPresentModeSetupHook({
    dispatchMedia,
    openPresentMode: event => {
      dispatchMedia({
        type: 'openPresentMode',
        activeIndex: event.state.activeIndex,
      })
    },
  })

  if (error) return <div>{error.message}</div>

  if (!loading && data?.myTrashedMedia.length === 0) {
    return (
      <p className="text-gray-600 dark:text-gray-400">
        {t('trash_page.empty', 'The trash is empty')}
      </p>
    )
  }

  return (
    <MediaGallery
      loading={loading}
      mediaState={mediaState}
      dispatchMedia={dispatchMedia}
    />
  )
}

const TrashPage = () => {
  const { t } = useTranslation()
  const isAdmin = useIsAdmin()

  return (
    <Layout title={t('trash_page.title', 'Trash')}>
      <h1 className="text-2xl mb-2">{t('trash_page.title', 'Trash')}</h1>
      <p className="mb-6 text-gray-600 dark:text-gray-400">
        {t(
          'trash_page.description',
          'Media in the trash is hidden from the gallery, but the files are kept on disk. Open a photo and use the restore button to bring it back.'
        )}
      </p>
      {isAdmin === undefined ? null : isAdmin ? (
        <TrashGallery />
      ) : (
        <p>
          {t('trash_page.admin_only', 'Only administrators can view the trash')}
        </p>
      )}
    </Layout>
  )
}

export default TrashPage
