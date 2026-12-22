import React, { useState } from 'react'
import { gql, useMutation } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { authToken } from '../../../helpers/authentication'
import { MediaType } from '../../../__generated__/globalTypes'
import { rotateMedia, rotateMediaVariables } from './__generated__/rotateMedia'

export const ROTATE_MEDIA_MUTATION = gql`
  mutation rotateMedia($mediaId: ID!, $degrees: Int!) {
    rotateMedia(mediaId: $mediaId, degrees: $degrees) {
      id
      rotation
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
      faces {
        id
        rectangle {
          minX
          maxX
          minY
          maxY
        }
      }
    }
  }
`

type MediaSidebarRotateProps = {
  media: {
    id: string
    type: MediaType
  }
}

/**
 * Turns a photo by 90 degrees, for photos without or with a wrong EXIF
 * orientation. Only the database and the cached images change, never the file.
 */
const MediaSidebarRotate = ({ media }: MediaSidebarRotateProps) => {
  const { t } = useTranslation()
  const [error, setError] = useState<string | null>(null)

  const [rotate, { loading }] = useMutation<rotateMedia, rotateMediaVariables>(
    ROTATE_MEDIA_MUTATION,
    {
      onCompleted: () => setError(null),
      onError: error =>
        setError(
          error.message === 'forbidden'
            ? t(
                'sidebar.media.rotate.forbidden',
                'Only the owner of the album can rotate this photo.'
              )
            : error.message
        ),
    }
  )

  if (media.type !== MediaType.Photo || !authToken()) return null

  const button = (degrees: number, label: string, symbol: string) => (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={loading}
      className="w-9 h-9 rounded border border-gray-200 dark:border-dark-input-border bg-gray-50 dark:bg-dark-input-bg hover:bg-gray-100 dark:hover:bg-dark-bg2 text-lg leading-none disabled:opacity-50"
      onClick={() => rotate({ variables: { mediaId: media.id, degrees } })}
    >
      {symbol}
    </button>
  )

  return (
    <div className="mx-4 my-4" data-testid="media-rotate">
      <div className="flex items-center gap-2">
        <h2 className="uppercase text-xs text-gray-900 dark:text-gray-300 font-semibold mr-2">
          {t('sidebar.media.rotate.title', 'Rotate')}
        </h2>
        {button(-90, t('sidebar.media.rotate.left', 'Rotate left'), '↺')}
        {button(90, t('sidebar.media.rotate.right', 'Rotate right'), '↻')}
        {loading && (
          <span className="text-sm text-gray-600 dark:text-gray-400">
            {t('sidebar.media.rotate.loading', 'Rotating…')}
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">
        {t(
          'sidebar.media.rotate.description',
          'Only the view changes, the file stays as it is.'
        )}
      </p>
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}

export default MediaSidebarRotate
