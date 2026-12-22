import React, { useState } from 'react'
import { gql, useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import Layout from '../../components/layout/Layout'
import { ProtectedImage } from '../../components/photoGallery/ProtectedMedia'
import { useIsAdmin } from '../../components/routes/AuthorizedRoute'
import { evictTrashedMedia } from '../../components/sidebar/MediaSidebar/MediaSidebarTrash'
import { Button } from '../../primitives/form/Input'
import Loader from '../../primitives/Loader'
import {
  myDuplicateMedia,
  myDuplicateMediaVariables,
  myDuplicateMedia_myDuplicateMedia,
} from './__generated__/myDuplicateMedia'
import { DuplicateMatch } from '../../__generated__/globalTypes'
import {
  setMediaTrashed,
  setMediaTrashedVariables,
} from '../../components/sidebar/MediaSidebar/__generated__/setMediaTrashed'
import { SET_MEDIA_TRASHED_MUTATION } from '../../components/sidebar/MediaSidebar/MediaSidebarTrash'
import classNames from 'classnames'
import {
  trashDuplicates,
  trashDuplicatesVariables,
} from './__generated__/trashDuplicates'

export const DUPLICATE_MEDIA_QUERY = gql`
  query myDuplicateMedia($match: DuplicateMatch) {
    myDuplicateMedia(match: $match) {
      key
      checksum
      media {
        id
        title
        path
        fileSize
        date
        blurhash
        thumbnail {
          url
        }
        highRes {
          url
          width
          height
        }
        album {
          id
          title
        }
      }
    }
  }
`

export const TRASH_DUPLICATES_MUTATION = gql`
  mutation trashDuplicates($keepMediaId: ID!) {
    trashDuplicates(keepMediaId: $keepMediaId) {
      id
      trashed
      album {
        id
      }
    }
  }
`

export const formatFileSize = (bytes: number | null) => {
  if (bytes === null) return null
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

type DuplicateSetProps = {
  set: myDuplicateMedia_myDuplicateMedia
  canTrash: boolean
}

const DuplicateSet = ({ set, canTrash }: DuplicateSetProps) => {
  const { t } = useTranslation()
  const [keepId, setKeepId] = useState(set.media[0].id)
  const [error, setError] = useState<string | null>(null)

  const [trashOthers, { loading }] = useMutation<
    trashDuplicates,
    trashDuplicatesVariables
  >(TRASH_DUPLICATES_MUTATION, {
    update: (cache, { data }) => {
      data?.trashDuplicates.forEach(media =>
        evictTrashedMedia(cache, media.id, media.album.id)
      )
    },
    onError: error => setError(error.message),
  })

  const othersCount = set.media.length - 1
  const size = formatFileSize(set.media[0].fileSize)

  const confirmAndTrash = () => {
    const keep = set.media.find(media => media.id === keepId)
    if (
      !confirm(
        t(
          'duplicates_page.confirm_trash',
          'Keep "{{path}}" and move the {{count}} other copies to the trash? The files stay on disk.',
          { path: keep?.path, count: othersCount }
        )
      )
    )
      return

    setError(null)
    trashOthers({ variables: { keepMediaId: keepId } })
  }

  return (
    <li className="mb-8" data-testid="duplicate-set">
      <h2 className="font-semibold mb-2">
        {t('duplicates_page.set_title', '{{count}} identical files', {
          count: set.media.length,
        })}
        {size && (
          <span className="font-normal text-gray-600 dark:text-gray-400">
            {' · '}
            {size}
          </span>
        )}
      </h2>
      <ul className="flex flex-wrap gap-4">
        {set.media.map(media => (
          <li key={media.id} className="w-56">
            <label className="block cursor-pointer">
              <div className="relative w-56 h-40 bg-gray-100 dark:bg-dark-bg2 rounded overflow-hidden mb-1">
                <ProtectedImage
                  className="w-full h-full object-cover"
                  src={media.thumbnail?.url}
                  blurhash={media.blurhash}
                  alt={media.title}
                  lazyLoading
                />
              </div>
              <div className="flex items-start gap-2">
                {canTrash && (
                  <input
                    type="radio"
                    className="mt-1"
                    name={`keep-${set.key}`}
                    checked={keepId === media.id}
                    onChange={() => setKeepId(media.id)}
                    aria-label={t('duplicates_page.keep', 'Keep {{path}}', {
                      path: media.path,
                    })}
                  />
                )}
                <div className="min-w-0">
                  <div className="text-sm break-all">{media.path}</div>
                  <div className="text-xs text-gray-600 dark:text-gray-400">
                    {new Date(media.date).toLocaleString()}
                  </div>
                </div>
              </div>
            </label>
          </li>
        ))}
      </ul>
      {canTrash && (
        <Button
          className="mt-3"
          variant="negative"
          disabled={loading}
          onClick={confirmAndTrash}
        >
          {t(
            'duplicates_page.trash_others',
            'Keep selected, move {{count}} others to trash',
            { count: othersCount }
          )}
        </Button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-red-600">
          {error}
        </p>
      )}
    </li>
  )
}

type SameNameSetProps = {
  set: myDuplicateMedia_myDuplicateMedia
  canTrash: boolean
}

/** Files with the same name and different content: each is kept or trashed on its own. */
const SameNameSet = ({ set, canTrash }: SameNameSetProps) => {
  const { t } = useTranslation()
  const [error, setError] = useState<string | null>(null)

  const [setTrashed, { loading }] = useMutation<
    setMediaTrashed,
    setMediaTrashedVariables
  >(SET_MEDIA_TRASHED_MUTATION, {
    refetchQueries: ['myDuplicateMedia'],
    onError: error => setError(error.message),
  })

  const largest = set.media.reduce<number | null>(
    (max, media) =>
      media.fileSize !== null && (max === null || media.fileSize > max)
        ? media.fileSize
        : max,
    null
  )

  return (
    <li className="mb-8" data-testid="duplicate-set">
      <h2 className="font-semibold mb-2 break-all">
        {t(
          'duplicates_page.same_name_title',
          '{{files}} files named "{{name}}"',
          {
            files: set.media.length,
            name: set.media[0].title,
          }
        )}
      </h2>
      <ul className="flex flex-wrap gap-4">
        {set.media.map(media => {
          const isLargest =
            largest !== null &&
            media.fileSize === largest &&
            set.media.filter(m => m.fileSize === largest).length === 1
          return (
            <li key={media.id} className="w-56">
              <div
                className={classNames(
                  'relative w-56 h-40 bg-gray-100 dark:bg-dark-bg2 rounded overflow-hidden mb-1 border-4',
                  isLargest ? 'border-green-500' : 'border-transparent'
                )}
              >
                <ProtectedImage
                  className="w-full h-full object-cover"
                  src={media.thumbnail?.url}
                  blurhash={media.blurhash}
                  alt={media.title}
                  lazyLoading
                />
              </div>
              <div className="text-sm break-all">{media.path}</div>
              <div className="text-xs text-gray-600 dark:text-gray-400">
                {[
                  formatFileSize(media.fileSize),
                  media.highRes &&
                    `${media.highRes.width} × ${media.highRes.height}`,
                  new Date(media.date).toLocaleString(),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
              {isLargest && (
                <div className="text-xs text-green-700 dark:text-green-400">
                  {t(
                    'duplicates_page.largest',
                    'Largest file, probably the best quality'
                  )}
                </div>
              )}
              {canTrash && (
                <Button
                  className="mt-1"
                  variant="negative"
                  disabled={loading}
                  onClick={() => {
                    setError(null)
                    setTrashed({
                      variables: { mediaId: media.id, trashed: true },
                    })
                  }}
                >
                  {t('duplicates_page.trash_this', 'Move to trash')}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-red-600">
          {error}
        </p>
      )}
    </li>
  )
}

const DuplicatesPage = () => {
  const { t } = useTranslation()
  const isAdmin = useIsAdmin()
  const [match, setMatch] = useState(DuplicateMatch.CONTENT)
  const { data, loading, error } = useQuery<
    myDuplicateMedia,
    myDuplicateMediaVariables
  >(DUPLICATE_MEDIA_QUERY, {
    variables: { match },
    fetchPolicy: 'cache-and-network',
  })

  const sets = data?.myDuplicateMedia ?? []

  return (
    <Layout title={t('duplicates_page.title', 'Duplicates')}>
      <h1 className="text-2xl mb-2">
        {t('duplicates_page.title', 'Duplicates')}
      </h1>
      <p className="mb-6 text-gray-600 dark:text-gray-400 max-w-3xl">
        {t(
          'duplicates_page.description',
          'Files with exactly the same content, among the photos and videos you can see. Files appear here once a scan has computed their checksum.'
        )}{' '}
        {isAdmin === false &&
          t(
            'duplicates_page.admin_only',
            'Only administrators can move copies to the trash.'
          )}
      </p>
      <div className="flex gap-2 mb-6" role="group">
        {[
          {
            value: DuplicateMatch.CONTENT,
            label: t('duplicates_page.match_content', 'Same content'),
          },
          {
            value: DuplicateMatch.FILE_NAME,
            label: t('duplicates_page.match_name', 'Same file name'),
          },
        ].map(option => (
          <Button
            key={option.value}
            aria-pressed={match === option.value}
            variant={match === option.value ? 'positive' : 'default'}
            onClick={() => setMatch(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      {match === DuplicateMatch.FILE_NAME && (
        <p className="mb-6 text-gray-600 dark:text-gray-400 max-w-3xl">
          {t(
            'duplicates_page.match_name_description',
            'Files with the same name but different content, e.g. resized, edited or WhatsApp copies. Check each one: different cameras also reuse names like IMG_0001.jpg.'
          )}
        </p>
      )}
      <Loader active={loading && !data} />
      {error && <div>{error.message}</div>}
      {!loading && !error && sets.length === 0 && (
        <p className="text-gray-600 dark:text-gray-400">
          {t('duplicates_page.empty', 'No duplicates found')}
        </p>
      )}
      <ul>
        {sets.map(set =>
          match === DuplicateMatch.FILE_NAME ? (
            <SameNameSet key={set.key} set={set} canTrash={!!isAdmin} />
          ) : (
            <DuplicateSet key={set.key} set={set} canTrash={!!isAdmin} />
          )
        )}
      </ul>
    </Layout>
  )
}

export default DuplicatesPage
