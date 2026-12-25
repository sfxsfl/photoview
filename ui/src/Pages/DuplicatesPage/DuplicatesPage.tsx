import React, { useEffect, useState } from 'react'
import {
  ApolloCache,
  gql,
  Reference,
  useMutation,
  useQuery,
} from '@apollo/client'
import useScrollPagination from '../../hooks/useScrollPagination'
import PaginateLoader from '../../components/PaginateLoader'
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
  classifyNameSet,
  NameSetStatus,
  NameSetVerdict,
} from './classifyNameSet'
import { trashMedia, trashMediaVariables } from './__generated__/trashMedia'
import {
  trashDuplicates,
  trashDuplicatesVariables,
} from './__generated__/trashDuplicates'

export const DUPLICATE_MEDIA_QUERY = gql`
  query myDuplicateMedia($match: DuplicateMatch, $limit: Int!, $offset: Int!) {
    myDuplicateMedia(
      match: $match
      paginate: { limit: $limit, offset: $offset }
    ) {
      key
      checksum
      media {
        id
        title
        path
        fileSize
        checksum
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
        exif {
          id
          camera
          maker
          dateShot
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

/** Duplicate sets loaded at a time: more follow while scrolling */
export const DUPLICATES_PAGE_SIZE = 30

type CachedSet = { media: Reference[] }

/**
 * Takes trashed files out of the loaded duplicate sets, and sets with fewer
 * than two files left out of the list, instead of loading it all again.
 */
export const removeTrashedFromCache = (
  cache: ApolloCache<unknown>,
  trashed: { id: string; album?: { id: string } | null }[]
) => {
  const ids = new Set(trashed.map(media => media.id))
  cache.modify({
    id: 'ROOT_QUERY',
    fields: {
      myDuplicateMedia(existing: CachedSet[], { readField }) {
        return existing
          .map(set => ({
            ...set,
            media: set.media.filter(
              media => !ids.has(readField<string>('id', media) ?? '')
            ),
          }))
          .filter(set => set.media.length > 1)
      },
    },
  })
  trashed.forEach(media =>
    evictTrashedMedia(cache, media.id, media.album?.id, ['myDuplicateMedia'])
  )
}

/** Photos the user marked to move to the trash together, by media id */
type DuplicateSelection = {
  selected: Set<string>
  toggle(mediaID: string): void
}

/**
 * Sets marked to carry out their choice together with other sets: each set
 * keeps the file chosen in it and sends the others to the trash.
 */
type BulkMark = {
  marked: boolean
  /** the files of the set to trash, or null to unmark it */
  setMarked(trashIDs: string[] | null): void
  /** grows when the user marks all sets */
  markAllRequest: number
}

/** Keeps the bulk mark of a set in step with the choice made in it */
const useBulkMark = (bulk: BulkMark | undefined, trashIDs: string[] | null) => {
  const key = trashIDs?.join(',') ?? ''
  useEffect(() => {
    if (bulk?.marked) bulk.setMarked(trashIDs)
  }, [key])
  useEffect(() => {
    if (bulk && bulk.markAllRequest > 0 && trashIDs) bulk.setMarked(trashIDs)
  }, [bulk?.markAllRequest])
}

const BulkCheckbox = ({
  bulk,
  trashIDs,
}: {
  bulk?: BulkMark
  trashIDs: string[]
}) => {
  const { t } = useTranslation()
  if (!bulk) return null
  return (
    <label
      className="flex items-center gap-2 cursor-pointer text-sm"
      title={t(
        'duplicates_page.bulk_mark_title',
        'Carry out the choice of this set together with other marked sets'
      )}
    >
      <input
        type="checkbox"
        data-testid="duplicate-bulk-mark"
        className="w-5 h-5 cursor-pointer"
        checked={bulk.marked}
        onChange={e => bulk.setMarked(e.target.checked ? trashIDs : null)}
      />
      {t('duplicates_page.bulk_mark', 'Mark')}
    </label>
  )
}

/** The check in the corner of a file's preview, to mark it for the trash */
const SelectCheck = ({
  media,
  selection,
}: {
  media: { id: string; path: string }
  selection?: DuplicateSelection
}) => {
  const { t } = useTranslation()
  if (!selection) return null
  const checked = selection.selected.has(media.id)
  return (
    <input
      type="checkbox"
      data-testid="duplicate-select"
      className="absolute z-[1] top-2 left-2 w-6 h-6 cursor-pointer accent-red-600"
      checked={checked}
      onChange={() => selection.toggle(media.id)}
      title={t('duplicates_page.select', 'Mark for the trash')}
      aria-label={t(
        'duplicates_page.select_path',
        'Mark {{path}} for the trash',
        {
          path: media.path,
        }
      )}
    />
  )
}

export const formatFileSize = (bytes: number | null) => {
  if (bytes === null) return null
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

type DuplicateSetProps = {
  set: myDuplicateMedia_myDuplicateMedia
  canTrash: boolean
  selection?: DuplicateSelection
  bulk?: BulkMark
}

const DuplicateSet = ({
  set,
  canTrash,
  selection,
  bulk,
}: DuplicateSetProps) => {
  const { t } = useTranslation()
  const [keepId, setKeepId] = useState(set.media[0].id)
  const [error, setError] = useState<string | null>(null)

  const [trashOthers, { loading }] = useMutation<
    trashDuplicates,
    trashDuplicatesVariables
  >(TRASH_DUPLICATES_MUTATION, {
    update: (cache, { data }) => {
      if (data) removeTrashedFromCache(cache, data.trashDuplicates)
    },
    onError: error => setError(error.message),
  })

  const othersCount = set.media.length - 1
  const size = formatFileSize(set.media[0].fileSize)
  const trashIDs = set.media
    .filter(media => media.id !== keepId)
    .map(media => media.id)
  useBulkMark(bulk, trashIDs)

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
          <li key={media.id} className="w-56 relative">
            <SelectCheck media={media} selection={selection} />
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
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <BulkCheckbox bulk={bulk} trashIDs={trashIDs} />
          <Button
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
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-red-600">
          {error}
        </p>
      )}
    </li>
  )
}

export const TRASH_MEDIA_MUTATION = gql`
  mutation trashMedia($mediaIds: [ID!]!) {
    trashMedia(mediaIds: $mediaIds) {
      id
      trashed
      album {
        id
      }
    }
  }
`

const STATUS_STYLE: Record<NameSetStatus, string> = {
  keep: 'border-green-500',
  identical: 'border-transparent',
  smaller: 'border-transparent',
  larger: 'border-amber-400',
  other: 'border-transparent',
  unknown: 'border-transparent',
}

/** The camera model, with the maker unless the model already names it */
export const cameraName = (
  exif: { maker: string | null; camera: string | null } | null
) => {
  const { maker, camera } = exif ?? { maker: null, camera: null }
  if (!camera) return maker ?? ''
  if (!maker || camera.toLowerCase().startsWith(maker.toLowerCase()))
    return camera
  return `${maker} ${camera}`
}

type SameNameSetProps = {
  set: myDuplicateMedia_myDuplicateMedia
  canTrash: boolean
  selection?: DuplicateSelection
  bulk?: BulkMark
}

/**
 * Files with the same name: grouped by their checksum and compared by size,
 * resolution and EXIF data, so it is clear which one to keep.
 */
const SameNameSet = ({ set, canTrash, selection, bulk }: SameNameSetProps) => {
  const { t } = useTranslation()
  const [keepId, setKeepId] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  const analysis = classifyNameSet(set.media, keepId)
  const keep = keepId ?? analysis.proposedKeepId

  const onCompleted = {
    update: (
      cache: ApolloCache<unknown>,
      {
        data,
      }: {
        data?: trashMedia | setMediaTrashed | null
      }
    ) => {
      if (!data) return
      const trashed =
        'trashMedia' in data ? data.trashMedia : [data.setMediaTrashed]
      removeTrashedFromCache(cache, trashed)
    },
    onError: (error: Error) => setError(error.message),
  }

  const [trashOne, { loading: trashingOne }] = useMutation<
    setMediaTrashed,
    setMediaTrashedVariables
  >(SET_MEDIA_TRASHED_MUTATION, onCompleted)
  const [trashMany, { loading: trashingMany }] = useMutation<
    trashMedia,
    trashMediaVariables
  >(TRASH_MEDIA_MUTATION, onCompleted)
  const loading = trashingOne || trashingMany

  const others = set.media.filter(media => media.id !== keep)
  const keepMedia = set.media.find(media => media.id === keep)
  // what the button of the set would trash: the others of the kept file,
  // or only identical copies when the files may be different photos
  const bulkTrashIDs = analysis.canTrashOthers
    ? others.map(media => media.id)
    : analysis.copyIds.length > 0
    ? analysis.copyIds
    : null
  useBulkMark(bulk, bulkTrashIDs)

  const trashCopies = () => {
    if (
      !confirm(
        t(
          'duplicates_page.confirm_trash_copies',
          'Move the {{copies}} identical copies to the trash? Of each file one copy stays, the files stay on disk.',
          { copies: analysis.copyIds.length }
        )
      )
    )
      return
    setError(null)
    trashMany({ variables: { mediaIds: analysis.copyIds } })
  }

  const trashOthers = () => {
    if (
      !confirm(
        t(
          'duplicates_page.confirm_trash_others',
          'Keep "{{path}}" and move the {{others}} other files to the trash? The files stay on disk.',
          { path: keepMedia?.path, others: others.length }
        )
      )
    )
      return
    setError(null)
    trashMany({ variables: { mediaIds: others.map(media => media.id) } })
  }

  const verdictText: Record<NameSetVerdict, string> = {
    identical: t(
      'duplicates_page.verdict.identical',
      'All files are identical (same checksum).'
    ),
    same_shot: t(
      'duplicates_page.verdict.same_shot',
      'Same shot (camera and time match) in different files, probably resized or edited versions.'
    ),
    different: t(
      'duplicates_page.verdict.different',
      'Probably different photos (other camera or time, or no EXIF data): please check yourself.'
    ),
    unknown: t(
      'duplicates_page.verdict.unknown',
      'The checksum of a file is not known yet: scan again first.'
    ),
  }

  const statusText: Record<NameSetStatus, string | null> = {
    keep:
      keep === analysis.proposedKeepId
        ? t('duplicates_page.status.keep_proposed', 'Keep: largest file')
        : t('duplicates_page.status.keep', 'Keep'),
    identical: t('duplicates_page.status.identical', 'Identical copy'),
    smaller: t('duplicates_page.status.smaller', 'Smaller version'),
    larger: t('duplicates_page.status.larger', 'Larger version'),
    other: null,
    unknown: t('duplicates_page.status.unknown', 'Checksum missing'),
  }

  return (
    <li className="mb-10" data-testid="duplicate-set">
      <h2 className="font-semibold break-all">
        {t(
          'duplicates_page.same_name_title',
          '{{files}} files named "{{name}}"',
          {
            files: set.media.length,
            name: set.media[0].title,
          }
        )}
      </h2>
      <p
        className="mb-3 text-sm text-gray-700 dark:text-gray-300"
        data-testid="duplicate-verdict"
      >
        {verdictText[analysis.verdict]}
      </p>
      <ul className="flex flex-wrap gap-4">
        {set.media.map(media => {
          const status = analysis.status[media.id]
          const camera = cameraName(media.exif)
          return (
            <li key={media.id} className="w-56 relative" data-status={status}>
              <SelectCheck media={media} selection={selection} />
              <label className="block cursor-pointer">
                <div
                  className={classNames(
                    'relative w-56 h-40 bg-gray-100 dark:bg-dark-bg2 rounded overflow-hidden mb-1 border-4',
                    STATUS_STYLE[status]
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
                <div className="flex items-start gap-2">
                  {canTrash && analysis.canTrashOthers && (
                    <input
                      type="radio"
                      className="mt-1"
                      name={`keep-${set.key}`}
                      checked={keep === media.id}
                      onChange={() => setKeepId(media.id)}
                      aria-label={t('duplicates_page.keep', 'Keep {{path}}', {
                        path: media.path,
                      })}
                    />
                  )}
                  <div className="min-w-0">
                    {statusText[status] && (
                      <div
                        className={classNames(
                          'text-xs font-semibold',
                          status === 'keep'
                            ? 'text-green-700 dark:text-green-400'
                            : status === 'larger'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-gray-700 dark:text-gray-300'
                        )}
                      >
                        {statusText[status]}
                      </div>
                    )}
                    <div className="text-sm break-all">{media.path}</div>
                    <div className="text-xs text-gray-600 dark:text-gray-400">
                      {[
                        formatFileSize(media.fileSize),
                        media.highRes &&
                          `${media.highRes.width} × ${media.highRes.height}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                    <div className="text-xs text-gray-600 dark:text-gray-400">
                      {[
                        camera,
                        media.exif?.dateShot &&
                          new Date(media.exif.dateShot).toLocaleString(),
                      ]
                        .filter(Boolean)
                        .join(' · ') ||
                        t('duplicates_page.no_exif', 'No EXIF data')}
                    </div>
                    {media.checksum && (
                      <div
                        className="text-xs text-gray-500 font-mono"
                        title={media.checksum}
                      >
                        {media.checksum.slice(0, 10)}
                      </div>
                    )}
                  </div>
                </div>
              </label>
              {canTrash && status !== 'keep' && (
                <Button
                  className="mt-1"
                  disabled={loading}
                  onClick={() => {
                    setError(null)
                    trashOne({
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
      {canTrash && bulkTrashIDs && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <BulkCheckbox bulk={bulk} trashIDs={bulkTrashIDs} />
          {analysis.canTrashOthers ? (
            <Button variant="negative" disabled={loading} onClick={trashOthers}>
              {t(
                'duplicates_page.trash_other_files',
                'Keep selected, move {{others}} others to trash',
                { others: others.length }
              )}
            </Button>
          ) : (
            <Button variant="negative" disabled={loading} onClick={trashCopies}>
              {t(
                'duplicates_page.trash_copies',
                'Move {{copies}} identical copies to trash',
                { copies: analysis.copyIds.length }
              )}
            </Button>
          )}
        </div>
      )}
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
  const [match, setMatchState] = useState(DuplicateMatch.CONTENT)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [trashError, setTrashError] = useState<string | null>(null)
  // sets marked to carry out their choice together: the files each would trash
  const [markedSets, setMarkedSets] = useState<Record<string, string[]>>({})
  const [markAllRequest, setMarkAllRequest] = useState(0)

  const { data, loading, error, fetchMore } = useQuery<
    myDuplicateMedia,
    myDuplicateMediaVariables
  >(DUPLICATE_MEDIA_QUERY, {
    variables: { match, limit: DUPLICATES_PAGE_SIZE, offset: 0 },
    fetchPolicy: 'cache-and-network',
    nextFetchPolicy: 'cache-first',
  })

  const { containerElem, finished } = useScrollPagination<myDuplicateMedia>({
    loading,
    fetchMore,
    data,
    getItems: data => data.myDuplicateMedia,
  })

  const [trashSelected, { loading: trashing }] = useMutation<
    trashMedia,
    trashMediaVariables
  >(TRASH_MEDIA_MUTATION, {
    update: (cache, { data }) => {
      if (data) removeTrashedFromCache(cache, data.trashMedia)
    },
    onCompleted: () => {
      setSelected(new Set())
      setMarkedSets({})
      setMarkAllRequest(0)
    },
    onError: error => setTrashError(error.message),
  })

  const sets = data?.myDuplicateMedia ?? []
  const canTrash = !!isAdmin

  const setMatch = (value: DuplicateMatch) => {
    setMatchState(value)
    setSelected(new Set())
    setMarkedSets({})
    setMarkAllRequest(0)
    setTrashError(null)
  }

  const selection: DuplicateSelection | undefined = canTrash
    ? {
        selected,
        toggle: mediaID => {
          const next = new Set(selected)
          if (next.has(mediaID)) next.delete(mediaID)
          else next.add(mediaID)
          setSelected(next)
          setTrashError(null)
        },
      }
    : undefined

  // only files still in the list count, e.g. not ones trashed one by one since
  const selectedIDs = sets
    .flatMap(set => set.media.map(media => media.id))
    .filter(id => selected.has(id))
  const uniqueSelectedIDs = [...new Set(selectedIDs)]

  const bulkFor = (key: string): BulkMark | undefined =>
    canTrash
      ? {
          marked: key in markedSets,
          markAllRequest,
          setMarked: trashIDs => {
            setTrashError(null)
            setMarkedSets(current => {
              const next = { ...current }
              if (trashIDs) next[key] = trashIDs
              else delete next[key]
              return next
            })
          },
        }
      : undefined
  const listedIDs = new Set(sets.flatMap(set => set.media.map(m => m.id)))
  const markedSetKeys = sets
    .map(set => set.key)
    .filter(key => key in markedSets)
  const markedTrashIDs = [
    ...new Set(
      markedSetKeys
        .flatMap(key => markedSets[key])
        .filter(id => listedIDs.has(id))
    ),
  ]

  const confirmAndTrashMarkedSets = () => {
    if (
      !confirm(
        t(
          'duplicates_page.confirm_trash_marked_sets',
          'Carry out the choice of the {{sets}} marked sets? Each keeps its chosen file; {{files}} files go to the trash. The files stay on disk.',
          { sets: markedSetKeys.length, files: markedTrashIDs.length }
        )
      )
    )
      return
    setTrashError(null)
    trashSelected({ variables: { mediaIds: markedTrashIDs } })
  }

  const confirmAndTrashSelected = () => {
    const emptied = sets.filter(set =>
      set.media.every(media => selected.has(media.id))
    ).length
    const question = t(
      'duplicates_page.confirm_trash_selected',
      'Move the {{files}} marked files to the trash? The files stay on disk.',
      { files: uniqueSelectedIDs.length }
    )
    const warning =
      emptied > 0
        ? '\n\n' +
          t(
            'duplicates_page.confirm_trash_all_of_set',
            'Careful: of {{sets}} sets all files are marked, none of them would stay in the gallery.',
            { sets: emptied }
          )
        : ''
    if (!confirm(question + warning)) return
    setTrashError(null)
    trashSelected({ variables: { mediaIds: uniqueSelectedIDs } })
  }

  return (
    <Layout title={t('duplicates_page.title', 'Duplicates')}>
      <h1 className="text-2xl mb-2">
        {t('duplicates_page.title', 'Duplicates')}
      </h1>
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
      <p className="mb-6 text-gray-600 dark:text-gray-400 max-w-3xl">
        {match === DuplicateMatch.CONTENT
          ? t(
              'duplicates_page.description',
              'Files with exactly the same content, among the photos and videos you can see. Files appear here once a scan has computed their checksum.'
            )
          : t(
              'duplicates_page.match_name_description',
              'Files with the same name, sorted by content, size and EXIF data. Identical files and smaller versions of the same shot can go to the trash together; files of other cameras with the same name, like IMG_0001.jpg, only one by one.'
            )}{' '}
        {canTrash
          ? t(
              'duplicates_page.select_hint',
              'Mark files with the check in their corner to move several to the trash at once.'
            )
          : isAdmin === false &&
            t(
              'duplicates_page.admin_only',
              'Only administrators can move copies to the trash.'
            )}
      </p>
      {canTrash && sets.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          <Button
            className="px-3"
            onClick={() => setMarkAllRequest(n => n + 1)}
          >
            {t('duplicates_page.mark_all_sets', 'Mark all sets')}
          </Button>
        </div>
      )}
      {(uniqueSelectedIDs.length > 0 || markedSetKeys.length > 0) && (
        <div
          data-testid="duplicate-selection-bar"
          className="sticky top-[60px] z-[9] -mx-3 px-3 lg:-mx-2 lg:px-2 py-3 mb-4 bg-white dark:bg-dark-bg border-b dark:border-dark-border flex flex-wrap items-center gap-2"
        >
          {markedSetKeys.length > 0 && (
            <>
              <span className="mr-2" data-testid="duplicate-marked-sets">
                {t('duplicates_page.marked_sets', '{{count}} sets marked', {
                  count: markedSetKeys.length,
                })}
              </span>
              <Button
                className="px-3"
                variant="negative"
                disabled={trashing}
                onClick={confirmAndTrashMarkedSets}
              >
                {t(
                  'duplicates_page.trash_marked_sets',
                  'Keep the choices, move {{files}} others to trash',
                  { files: markedTrashIDs.length }
                )}
              </Button>
              <Button
                className="px-3"
                onClick={() => {
                  setMarkedSets({})
                  setMarkAllRequest(0)
                }}
              >
                {t('duplicates_page.unmark_sets', 'Unmark sets')}
              </Button>
            </>
          )}
          {uniqueSelectedIDs.length > 0 && (
            <>
              <span className="mr-2">
                {t('duplicates_page.selected', '{{files}} marked', {
                  files: uniqueSelectedIDs.length,
                })}
              </span>
              <Button
                className="px-3"
                variant="negative"
                disabled={trashing}
                onClick={confirmAndTrashSelected}
              >
                {t('duplicates_page.trash_selected', 'Move to trash')} (
                {uniqueSelectedIDs.length})
              </Button>
              <Button className="px-3" onClick={() => setSelected(new Set())}>
                {t('people_page.selection.clear', 'Clear selection')}
              </Button>
            </>
          )}
          {trashError && (
            <span role="alert" className="text-red-600">
              {trashError}
            </span>
          )}
        </div>
      )}
      <Loader active={loading && !data} />
      {error && <div>{error.message}</div>}
      {!loading && !error && sets.length === 0 && (
        <p className="text-gray-600 dark:text-gray-400">
          {t('duplicates_page.empty', 'No duplicates found')}
        </p>
      )}
      <ul ref={containerElem}>
        {sets.map(set =>
          match === DuplicateMatch.FILE_NAME ? (
            <SameNameSet
              key={set.key}
              set={set}
              canTrash={canTrash}
              selection={selection}
              bulk={bulkFor(set.key)}
            />
          ) : (
            <DuplicateSet
              key={set.key}
              set={set}
              canTrash={canTrash}
              selection={selection}
              bulk={bulkFor(set.key)}
            />
          )
        )}
      </ul>
      <PaginateLoader
        active={!finished && !loading && sets.length > 0}
        text={t('duplicates_page.loading_more', 'Loading more duplicates')}
      />
    </Layout>
  )
}

export default DuplicatesPage
