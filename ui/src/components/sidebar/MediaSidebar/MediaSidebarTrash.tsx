import { ApolloCache, gql, useMutation } from '@apollo/client'
import React, { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { useIsAdmin } from '../../routes/AuthorizedRoute'
import { SidebarContext } from '../Sidebar'
import { ReactComponent as TrashIcon } from '../icons/shareDeleteIcon.svg'
import { ReactComponent as RestoreIcon } from './icons/restoreIcon.svg'
import {
  setMediaTrashed,
  setMediaTrashedVariables,
} from './__generated__/setMediaTrashed'

export const SET_MEDIA_TRASHED_MUTATION = gql`
  mutation setMediaTrashed($mediaId: ID!, $trashed: Boolean!) {
    setMediaTrashed(mediaId: $mediaId, trashed: $trashed) {
      id
      trashed
    }
  }
`

// Root query fields that list media, and so must be refetched when a media
// moves in or out of the trash
const MEDIA_LIST_FIELDS = [
  'myTrashedMedia',
  'myTimeline',
  'myMedia',
  'myAlbums',
  'search',
  'myMediaGeoJson',
  'myFaceGroups',
  'faceGroup',
  'myDuplicateMedia',
]

export const evictTrashedMedia = (
  cache: ApolloCache<unknown>,
  mediaId: string,
  albumId?: string,
  /** lists the caller updates itself, so they need not load again */
  keepFields: string[] = []
) => {
  // Evicting the media removes it from every cached list that references it
  cache.evict({ id: cache.identify({ __typename: 'Media', id: mediaId }) })

  MEDIA_LIST_FIELDS.filter(
    fieldName => !keepFields.includes(fieldName)
  ).forEach(fieldName => cache.evict({ id: 'ROOT_QUERY', fieldName }))

  if (albumId) {
    const albumCacheId = cache.identify({ __typename: 'Album', id: albumId })
    cache.evict({ id: albumCacheId, fieldName: 'media' })
    cache.evict({ id: albumCacheId, fieldName: 'thumbnail' })
  }

  cache.gc()
}

type MediaSidebarTrashButtonProps = {
  media: {
    id: string
    trashed?: boolean
    album?: { id: string }
  }
}

/**
 * Button for the media sidebar header, that lets an admin move the media to the trash,
 * or restore it when it is already in the trash. The file on disk is never touched.
 */
const MediaSidebarTrashButton = ({ media }: MediaSidebarTrashButtonProps) => {
  const { t } = useTranslation()
  const isAdmin = useIsAdmin()
  const { updateSidebar } = useContext(SidebarContext)

  const [setTrashed, { loading }] = useMutation<
    setMediaTrashed,
    setMediaTrashedVariables
  >(SET_MEDIA_TRASHED_MUTATION, {
    update: cache => evictTrashedMedia(cache, media.id, media.album?.id),
    onCompleted: () => updateSidebar(null),
  })

  if (!isAdmin || media.trashed === undefined) return null

  const restore = media.trashed
  const title = restore
    ? t('sidebar.media.trash.restore', 'Restore from trash')
    : t('sidebar.media.trash.move_to_trash', 'Move to trash')
  const Icon = restore ? RestoreIcon : TrashIcon

  return (
    <button
      title={title}
      aria-label={title}
      disabled={loading}
      className={`text-[#1F2021] dark:text-[#abadaf] disabled:opacity-50 ${
        restore
          ? 'hover:text-green-700 dark:hover:text-green-400'
          : 'hover:text-red-600 dark:hover:text-red-400'
      }`}
      onClick={() =>
        setTrashed({ variables: { mediaId: media.id, trashed: !restore } })
      }
    >
      <Icon className="m-2" />
    </button>
  )
}

export default MediaSidebarTrashButton
