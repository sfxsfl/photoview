import React, { useEffect, useState } from 'react'
import { gql, useApolloClient, useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import Modal from '../../../primitives/Modal'
import { MediaType } from '../../../__generated__/globalTypes'
import { ROTATE_MEDIA_MUTATION } from '../../sidebar/MediaSidebar/MediaSidebarRotate'
import { MediaSelectionState, useMediaSelection } from './MediaSelectionContext'
import ExportDialog from './ExportDialog'
import ShareSelectionDialog from './ShareSelectionDialog'
import MoveSelectionDialog from './MoveSelectionDialog'
import SelectionSlideshow from './SelectionSlideshow'
import TagSelectionDialog from '../../tags/TagSelectionDialog'
import AddToPersonCollectionModal from '../../../Pages/PersonCollectionPage/AddToPersonCollectionModal'
import { usePageMediaActions } from './pageMediaActions'
import {
  FAVORITE_MEDIA_LIST_MUTATION,
  MEDIA_SELECTION_INFO_QUERY,
  RESTORE_MEDIA_MUTATION,
  TRASH_SELECTION_MUTATION,
} from './selectionQueries'
import {
  mediaSelectionInfo,
  mediaSelectionInfoVariables,
} from './__generated__/mediaSelectionInfo'
import {
  favoriteMediaList,
  favoriteMediaListVariables,
} from './__generated__/favoriteMediaList'
import {
  trashSelection,
  trashSelectionVariables,
} from './__generated__/trashSelection'
import {
  restoreMedia,
  restoreMediaVariables,
} from './__generated__/restoreMedia'

type Dialog =
  | 'export'
  | 'share'
  | 'move'
  | 'trash'
  | 'slideshow'
  | 'tags'
  | 'collection'
  | null

type BarButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'negative'
}

const BarButton = ({ variant, className, ...props }: BarButtonProps) => (
  <button
    type="button"
    className={`px-3 py-1 rounded border text-sm whitespace-nowrap disabled:opacity-40 disabled:cursor-default ${
      variant === 'negative'
        ? 'border-red-200 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-900/30'
        : 'border-gray-300 hover:bg-gray-100 dark:border-dark-input-border dark:hover:bg-dark-bg2'
    } ${className ?? ''}`}
    {...props}
  />
)

type CachedMedia = { id: string; type?: MediaType; favorite?: boolean }

/**
 * The bar above the galleries while photos are marked: how many, mark all or
 * none, and what can be done with them. Also tells what the last action did.
 */
const SelectionBar = () => {
  const selection = useMediaSelection()
  // photos can't be marked, e.g. without being logged in
  if (!selection) return null
  return <SelectionBarContent selection={selection} />
}

const SelectionBarContent = ({
  selection,
}: {
  selection: MediaSelectionState
}) => {
  const { t } = useTranslation()
  const pageActions = usePageMediaActions()
  const client = useApolloClient()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [message, setMessage] = useState<{
    text: string
    error?: boolean
  } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const selected = selection.selected
  const mediaIDs = [...selected].sort()

  const { data, previousData } = useQuery<
    mediaSelectionInfo,
    mediaSelectionInfoVariables
  >(MEDIA_SELECTION_INFO_QUERY, {
    variables: { mediaIds: mediaIDs },
    skip: selected.size === 0,
    fetchPolicy: 'network-only',
  })
  const info = (data ?? previousData)?.mediaSelectionInfo

  const [favorite] = useMutation<favoriteMediaList, favoriteMediaListVariables>(
    FAVORITE_MEDIA_LIST_MUTATION
  )
  const [trash] = useMutation<trashSelection, trashSelectionVariables>(
    TRASH_SELECTION_MUTATION
  )
  const [restore] = useMutation<restoreMedia, restoreMediaVariables>(
    RESTORE_MEDIA_MUTATION
  )

  useEffect(() => {
    if (!message || message.error) return
    const timeout = window.setTimeout(() => setMessage(null), 8000)
    return () => window.clearTimeout(timeout)
  }, [message])

  const visible = selection.visibleMediaIDs()
  // the marked media in the order they are shown
  const ordered = [
    ...visible.filter(id => selected.has(id)),
    ...mediaIDs.filter(id => !visible.includes(id)),
  ]
  const allSelected =
    visible.length > 0 && visible.every(id => selected.has(id))

  const cached = (id: string) =>
    client.cache.readFragment<CachedMedia>({
      id: client.cache.identify({ __typename: 'Media', id }),
      fragment: MEDIA_TYPE_FRAGMENT,
      returnPartialData: true,
    })
  const allFavorites =
    ordered.length > 0 && ordered.every(id => cached(id)?.favorite === true)

  const done = (text: string) => {
    setMessage({ text })
    setDialog(null)
    selection.clear()
  }
  const failed = (error: unknown) => {
    setMessage({ text: (error as Error).message, error: true })
    setDialog(null)
  }
  // the pages show the media again without those that left them
  const reloadPages = () => client.refetchQueries({ include: 'active' })

  const run = async (name: string, action: () => Promise<void>) => {
    if (busy) return
    setBusy(name)
    try {
      await action()
    } catch (error) {
      failed(error)
    } finally {
      setBusy(null)
    }
  }

  const toggleFavorites = () =>
    run('favorite', async () => {
      await favorite({
        variables: { mediaIds: ordered, favorite: !allFavorites },
        optimisticResponse: {
          favoriteMediaList: ordered.map(id => ({
            __typename: 'Media',
            id,
            favorite: !allFavorites,
          })),
        },
      })
      done(
        allFavorites
          ? t('selection.done.unfavorite', 'Removed from favorites.')
          : t('selection.done.favorite', 'Marked as favorites.')
      )
    })

  const rotate = () =>
    run('rotate', async () => {
      const photos = ordered.filter(id => cached(id)?.type !== MediaType.Video)
      for (let i = 0; i < photos.length; i++) {
        setMessage({
          text: t('selection.rotating', 'Rotating {{done}} of {{count}}…', {
            done: i + 1,
            count: photos.length,
          }),
        })
        await client.mutate({
          mutation: ROTATE_MEDIA_MUTATION,
          variables: { mediaId: photos[i], degrees: 90 },
        })
      }
      setMessage({
        text: t('selection.done.rotate', '{{count}} photos rotated.', {
          count: photos.length,
        }),
      })
    })

  const trashSelected = () =>
    run('trash', async () => {
      await trash({ variables: { mediaIds: ordered } })
      await reloadPages()
      done(
        t('selection.done.trash', '{{count}} moved to the trash.', {
          count: ordered.length,
        })
      )
    })

  const restoreSelected = () =>
    run('restore', async () => {
      await restore({ variables: { mediaIds: ordered } })
      await reloadPages()
      done(
        t('selection.done.restore', '{{count}} restored.', {
          count: ordered.length,
        })
      )
    })

  const bar = selected.size > 0 && (
    <div
      className="sticky top-[72px] lg:top-[68px] z-10 -mx-1 mb-3 px-3 py-2 rounded bg-blue-50 dark:bg-[#1f2a37] border border-blue-200 dark:border-blue-900 shadow-sm flex flex-wrap items-center gap-2"
      role="toolbar"
      aria-label={t('selection.toolbar', 'Marked photos')}
      data-testid="selection-bar"
    >
      <button
        type="button"
        className="w-7 h-7 rounded-full hover:bg-blue-100 dark:hover:bg-dark-bg2 text-lg leading-none"
        title={t('selection.clear', 'Clear selection (Esc)')}
        aria-label={t('selection.clear', 'Clear selection (Esc)')}
        onClick={selection.clear}
      >
        ×
      </button>
      <span className="font-semibold mr-2" data-testid="selection-count">
        {t('selection.count', '{{count}} selected', { count: selected.size })}
      </span>
      {!allSelected && visible.length > 0 && (
        <BarButton onClick={selection.selectAll}>
          {t('selection.select_all', 'Select all ({{count}})', {
            count: visible.length,
          })}
        </BarButton>
      )}
      {pageActions.actions.length > 0 && (
        <div
          role="group"
          aria-label={pageActions.group ?? undefined}
          className="flex flex-wrap items-center gap-2 pl-3 ml-1 border-l border-blue-200 dark:border-blue-900"
          data-testid="page-actions"
        >
          {pageActions.group && (
            <span className="text-xs uppercase font-semibold text-gray-600 dark:text-gray-400">
              {pageActions.group}
            </span>
          )}
          {pageActions.actions.map(action => (
            <BarButton
              key={action.key}
              variant={action.variant === 'negative' ? 'negative' : undefined}
              onClick={() => action.run(ordered, true)}
            >
              {action.label} ({selected.size})
            </BarButton>
          ))}
        </div>
      )}
      <span className="flex-1" />
      <BarButton onClick={() => setDialog('export')}>
        {t('selection.action.export', 'Export')}
      </BarButton>
      <BarButton onClick={() => setDialog('slideshow')}>
        {t('selection.action.slideshow', 'Slideshow')}
      </BarButton>
      <BarButton disabled={!!busy} onClick={toggleFavorites}>
        {allFavorites
          ? t('selection.action.unfavorite', 'Remove favorite')
          : t('selection.action.favorite', 'Favorite')}
      </BarButton>
      {info?.canMove && (
        <BarButton disabled={!!busy} onClick={rotate}>
          {t('selection.action.rotate', 'Rotate')}
        </BarButton>
      )}
      {info?.canTag && (
        <BarButton onClick={() => setDialog('tags')}>
          {t('selection.action.tags', 'Tags')}
        </BarButton>
      )}
      <BarButton
        title={t(
          'selection.action.person_collection_hint',
          'Add the photos to a group of people, e.g. group photos of people without a name'
        )}
        onClick={() => setDialog('collection')}
      >
        {t('selection.action.person_collection', 'Group of people')}
      </BarButton>
      {info?.canShare && (
        <BarButton onClick={() => setDialog('share')}>
          {t('selection.action.share', 'Share')}
        </BarButton>
      )}
      {info?.canMove && (
        <BarButton onClick={() => setDialog('move')}>
          {t('selection.action.move', 'Move')}
        </BarButton>
      )}
      {info?.canRestore && (
        <BarButton disabled={!!busy} onClick={restoreSelected}>
          {t('selection.action.restore', 'Restore')}
        </BarButton>
      )}
      {info?.canTrash && (
        <BarButton variant="negative" onClick={() => setDialog('trash')}>
          {t('selection.action.trash', 'Trash')}
        </BarButton>
      )}
    </div>
  )

  return (
    <>
      {bar}
      {message && (
        <div
          role={message.error ? 'alert' : 'status'}
          data-testid="selection-message"
          className={`fixed z-30 left-1/2 -translate-x-1/2 transform bottom-24 lg:bottom-6 max-w-[calc(100%-24px)] px-4 py-2 rounded shadow-md text-sm flex items-center gap-3 ${
            message.error
              ? 'bg-red-600 text-white'
              : 'bg-gray-800 text-white dark:bg-gray-200 dark:text-gray-900'
          }`}
        >
          <span>{message.text}</span>
          <button
            type="button"
            className="opacity-70 hover:opacity-100"
            aria-label={t('general.action.close', 'Close')}
            onClick={() => setMessage(null)}
          >
            ×
          </button>
        </div>
      )}
      {dialog === 'export' && (
        <ExportDialog
          open
          mediaIDs={ordered}
          onClose={() => setDialog(null)}
          onExported={() =>
            done(
              t(
                'selection.done.export',
                'The download of {{count}} files starts.',
                {
                  count: ordered.length,
                }
              )
            )
          }
        />
      )}
      {dialog === 'share' && (
        <ShareSelectionDialog
          open
          mediaIDs={ordered}
          onClose={() => setDialog(null)}
          onShared={target =>
            done(
              t('selection.done.share', '{{count}} shared with {{target}}.', {
                count: ordered.length,
                target,
              })
            )
          }
        />
      )}
      {dialog === 'move' && (
        <MoveSelectionDialog
          open
          mediaIDs={ordered}
          onClose={() => setDialog(null)}
          onMoved={async (result, folder) => {
            await reloadPages()
            const parts = [
              t('selection.done.move', '{{count}} moved to {{folder}}.', {
                count: result.moved.length,
                folder,
              }),
            ]
            if (result.renamed > 0) {
              parts.push(
                t(
                  'selection.done.renamed',
                  '{{count}} got a new name, as the name was taken.',
                  { count: result.renamed }
                )
              )
            }
            if (result.facesToDetect > 0) {
              parts.push(
                t(
                  'selection.done.faces',
                  'Faces are searched in {{count}} photos in the background.',
                  { count: result.facesToDetect }
                )
              )
            }
            if (result.failed.length > 0) {
              setMessage({
                text: [
                  ...parts,
                  t('selection.done.move_failed', 'Stopped: {{reason}}', {
                    reason: result.failed.join('; '),
                  }),
                ].join(' '),
                error: true,
              })
              setDialog(null)
              selection.clear()
            } else {
              done(parts.join(' '))
            }
          }}
        />
      )}
      {dialog === 'trash' && (
        <Modal
          open
          onClose={() => setDialog(null)}
          title={t('selection.trash.title', 'Move to trash')}
          description={t(
            'selection.trash.description',
            'Move the {{count}} marked photos to the trash? They disappear from Photoview for everyone and can be restored from the trash. The files stay on disk.',
            { count: ordered.length }
          )}
          actions={[
            {
              key: 'cancel',
              label: t('general.action.cancel', 'Cancel'),
              onClick: () => setDialog(null),
            },
            {
              key: 'trash',
              label: t('selection.action.trash', 'Trash'),
              variant: 'negative',
              onClick: trashSelected,
            },
          ]}
        />
      )}
      {dialog === 'tags' && (
        <TagSelectionDialog
          open
          mediaIDs={ordered}
          tags={info?.tags ?? []}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'collection' && (
        <AddToPersonCollectionModal
          open
          mediaIDs={ordered}
          onClose={() => setDialog(null)}
          onAdded={name =>
            setMessage({
              text: t(
                'selection.message.person_collection',
                '{{count}} photos added to "{{name}}".',
                { count: ordered.length, name }
              ),
            })
          }
        />
      )}
      {dialog === 'slideshow' && (
        <SelectionSlideshow
          mediaIDs={ordered}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  )
}

const MEDIA_TYPE_FRAGMENT = gql`
  fragment SelectionMediaFields on Media {
    id
    type
    favorite
  }
`

export default SelectionBar
