import React, { useState } from 'react'
import { gql, useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Button } from '../../../primitives/form/Input'
import {
  mediaPublication,
  mediaPublicationVariables,
} from './__generated__/mediaPublication'
import {
  unpublishMedia,
  unpublishMediaVariables,
} from './__generated__/unpublishMedia'

export const MEDIA_PUBLICATION_QUERY = gql`
  query mediaPublication($id: ID!) {
    media(id: $id) {
      id
      publication {
        ownerName
        originFolder
        canUndo
      }
    }
  }
`

export const UNPUBLISH_MEDIA_MUTATION = gql`
  mutation unpublishMedia($ids: [ID!]!) {
    unpublishMedia(mediaIds: $ids) {
      failed
    }
  }
`

/**
 * For a photo its owner shared by moving it into a group's Public folder:
 * who shared it, and for them a button that moves it back.
 */
const MediaSidebarPublication = ({ mediaID }: { mediaID: string }) => {
  const { t } = useTranslation()
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const { data } = useQuery<mediaPublication, mediaPublicationVariables>(
    MEDIA_PUBLICATION_QUERY,
    { variables: { id: mediaID } }
  )
  const [unpublish, { loading }] = useMutation<
    unpublishMedia,
    unpublishMediaVariables
  >(UNPUBLISH_MEDIA_MUTATION)

  const publication = data?.media.publication
  if (!publication && !done) return null

  const run = async () => {
    setError(null)
    try {
      const result = await unpublish({
        variables: { ids: [mediaID] },
        // the photo left this folder and its person
        update: cache => {
          ;[
            'myMedia',
            'myAlbums',
            'myTimeline',
            'myFaceGroups',
            'faceGroup',
            'album',
          ].forEach(fieldName => cache.evict({ id: 'ROOT_QUERY', fieldName }))
          cache.evict({
            id: cache.identify({ __typename: 'Media', id: mediaID }),
            fieldName: 'publication',
          })
          cache.gc()
        },
      })
      const failed = result.data?.unpublishMedia.failed ?? []
      if (failed.length > 0) setError(failed.join(', '))
      else setDone(true)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="mx-4 my-4" data-testid="media-publication">
      <h2 className="uppercase text-xs text-gray-900 dark:text-gray-300 font-semibold">
        {t('sidebar.publication.title', 'Shared by its owner')}
      </h2>
      {done ? (
        <p className="text-sm mt-1">
          {t(
            'sidebar.publication.undone',
            'The photo is back in its folder and private again.'
          )}
        </p>
      ) : (
        publication && (
          <>
            <p className="text-sm mt-1">
              {t('sidebar.publication.by', 'Shared by {{name}}', {
                name: publication.ownerName,
              })}
              {publication.originFolder && (
                <span className="block text-gray-500 break-all">
                  {t('sidebar.publication.from', 'from {{folder}}', {
                    folder: publication.originFolder,
                  })}
                </span>
              )}
            </p>
            {publication.canUndo && (
              <Button
                className="mt-2"
                disabled={loading}
                data-testid="media-unpublish"
                title={t(
                  'sidebar.publication.undo_title',
                  'Moves the photo back into the folder it came from: only you see it again'
                )}
                onClick={run}
              >
                {t('sidebar.publication.undo', 'Make private again')}
              </Button>
            )}
          </>
        )
      )}
      {error && <p className="text-sm text-red-600 mt-1">{error}</p>}
    </div>
  )
}

export default MediaSidebarPublication
