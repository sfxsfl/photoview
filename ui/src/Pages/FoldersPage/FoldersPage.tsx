import React, { useState } from 'react'
import { ApolloCache, useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import Layout from '../../components/layout/Layout'
import Modal from '../../primitives/Modal'
import { FolderMode } from '../../__generated__/globalTypes'
import {
  FOLDER_CHILDREN_QUERY,
  FOLDER_ROOTS_QUERY,
  SET_FOLDER_MODE_MUTATION,
} from './folderQueries'
import { FolderFields } from './__generated__/FolderFields'
import { folderRoots } from './__generated__/folderRoots'
import {
  folderChildren,
  folderChildrenVariables,
} from './__generated__/folderChildren'
import {
  setFolderMode,
  setFolderModeVariables,
} from './__generated__/setFolderMode'

// the choice of the select that lets a folder do what its parent does
const INHERIT = 'INHERIT'

type PendingChange = {
  folder: FolderFields
  mode: FolderMode | null
  newMode: FolderMode
}

type FolderTreeContext = {
  change(
    folder: FolderFields,
    mode: FolderMode | null,
    inherited: FolderMode
  ): void
  busyPath: string | null
}

const useModeLabel = () => {
  const { t } = useTranslation()
  return (mode: FolderMode) => {
    switch (mode) {
      case FolderMode.NORMAL:
        return t('folders_page.mode.normal', 'Show')
      case FolderMode.NO_FACES:
        return t('folders_page.mode.no_faces', 'Show, without face recognition')
      case FolderMode.EXCLUDE:
        return t('folders_page.mode.exclude', 'Exclude from Photoview')
    }
  }
}

const FolderIcon = ({ mode }: { mode: FolderMode }) => (
  <svg
    viewBox="0 0 24 24"
    className="w-5 h-5 flex-shrink-0"
    aria-hidden
    fill={
      mode == FolderMode.EXCLUDE
        ? '#c2c6cc'
        : mode == FolderMode.NO_FACES
        ? '#e8b04b'
        : '#4a90d9'
    }
  >
    <path d="M10 4l2 2h8a2 2 0 012 2v10a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2h6z" />
  </svg>
)

const FolderChildren = ({
  path,
  depth,
  inherited,
  context,
}: {
  path: string
  depth: number
  inherited: FolderMode
  context: FolderTreeContext
}) => {
  const { t } = useTranslation()
  const { data, loading, error } = useQuery<
    folderChildren,
    folderChildrenVariables
  >(FOLDER_CHILDREN_QUERY, { variables: { path } })

  if (error) {
    return <p className="text-red-600 text-sm py-1">{error.message}</p>
  }
  if (loading && !data) {
    return (
      <p
        className="text-sm text-gray-500 py-1"
        style={{ paddingLeft: depth * 20 + 28 }}
      >
        {t('general.loading.default', 'Loading...')}
      </p>
    )
  }
  return (
    <ul>
      {data?.folderChildren.map(child => (
        <FolderRow
          key={child.path}
          folder={child}
          depth={depth}
          inherited={inherited}
          context={context}
        />
      ))}
    </ul>
  )
}

const FolderRow = ({
  folder,
  depth,
  inherited,
  context,
}: {
  folder: FolderFields
  depth: number
  /** what the folder does when nothing is set for it */
  inherited: FolderMode
  context: FolderTreeContext
}) => {
  const { t } = useTranslation()
  const modeLabel = useModeLabel()
  const [expanded, setExpanded] = useState(false)

  const excludedAbove =
    inherited == FolderMode.EXCLUDE && folder.mode != FolderMode.EXCLUDE
  const disabled =
    !folder.canEdit || excludedAbove || context.busyPath == folder.path

  return (
    <li>
      <div
        className="flex flex-wrap sm:flex-nowrap items-center gap-x-2 gap-y-1 py-1.5 pr-2 border-b border-gray-100 dark:border-dark-border hover:bg-gray-50 dark:hover:bg-[#2a2f35]"
        style={{ paddingLeft: depth * 20 }}
        data-testid="folder-row"
      >
        <button
          type="button"
          className="w-6 h-6 flex items-center justify-center flex-shrink-0 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:invisible"
          disabled={!folder.hasSubfolders}
          aria-expanded={expanded}
          aria-label={
            expanded
              ? t('folders_page.collapse', 'Collapse {{name}}', {
                  name: folder.name,
                })
              : t('folders_page.expand', 'Expand {{name}}', {
                  name: folder.name,
                })
          }
          onClick={() => setExpanded(!expanded)}
        >
          <svg
            viewBox="0 0 24 24"
            className={`w-4 h-4 transform transition-transform ${
              expanded ? 'rotate-90' : ''
            }`}
            aria-hidden
          >
            <path
              d="M9 6l6 6-6 6"
              stroke="currentColor"
              strokeWidth={2}
              fill="none"
              strokeLinecap="round"
            />
          </svg>
        </button>
        <FolderIcon mode={folder.effectiveMode} />
        <div className="flex-1 min-w-0">
          <div
            className={`truncate ${
              folder.effectiveMode == FolderMode.EXCLUDE
                ? 'text-gray-400 dark:text-gray-500'
                : ''
            }`}
            title={folder.path}
          >
            {folder.albumId ? (
              <Link to={`/album/${folder.albumId}`} className="hover:underline">
                {folder.name}
              </Link>
            ) : (
              folder.name
            )}
          </div>
          <div className="text-xs text-gray-500 dark:text-gray-400">
            {t('folders_page.file_count', '{{count}} files', {
              count: folder.fileCount,
            })}
            {folder.effectiveMode != FolderMode.NORMAL && (
              <span
                className={`ml-2 px-1.5 rounded ${
                  folder.effectiveMode == FolderMode.EXCLUDE
                    ? 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200'
                }`}
                data-testid="folder-mode-badge"
              >
                {folder.effectiveMode == FolderMode.EXCLUDE
                  ? t('folders_page.badge.excluded', 'excluded')
                  : t('folders_page.badge.no_faces', 'no face recognition')}
                {folder.mode == null &&
                  ' ' + t('folders_page.badge.inherited', '(from above)')}
              </span>
            )}
          </div>
        </div>
        <select
          className="flex-shrink-0 w-[calc(100%-56px)] ml-14 sm:w-auto sm:ml-0 text-sm border rounded px-2 py-1 bg-white dark:bg-dark-input-bg dark:border-dark-input-border disabled:opacity-50"
          value={folder.mode ?? INHERIT}
          disabled={disabled}
          aria-label={t('folders_page.mode_for', 'Setting for {{name}}', {
            name: folder.name,
          })}
          title={
            excludedAbove
              ? t(
                  'folders_page.excluded_above',
                  'A folder above is excluded, and with it this one'
                )
              : undefined
          }
          data-testid="folder-mode"
          onChange={e => {
            const value = e.target.value
            context.change(
              folder,
              value == INHERIT ? null : (value as FolderMode),
              inherited
            )
          }}
        >
          <option value={INHERIT}>
            {depth == 0
              ? t('folders_page.mode.default', 'Default: {{mode}}', {
                  mode: modeLabel(inherited),
                })
              : t('folders_page.mode.inherit', 'Like above: {{mode}}', {
                  mode: modeLabel(inherited),
                })}
          </option>
          <option value={FolderMode.NORMAL}>
            {modeLabel(FolderMode.NORMAL)}
          </option>
          <option value={FolderMode.NO_FACES}>
            {modeLabel(FolderMode.NO_FACES)}
          </option>
          <option value={FolderMode.EXCLUDE} disabled={folder.protected}>
            {modeLabel(FolderMode.EXCLUDE)}
            {folder.protected
              ? ' ' + t('folders_page.protected', '(folder of a user)')
              : ''}
          </option>
        </select>
      </div>
      {expanded && (
        <FolderChildren
          path={folder.path}
          depth={depth + 1}
          inherited={folder.effectiveMode}
          context={context}
        />
      )}
    </li>
  )
}

/**
 * Photos, albums and people change with a folder's setting; the folder
 * explorer's own answers are fetched again instead.
 */
const forgetChangedData = (cache: ApolloCache<unknown>) => {
  const keep = ['siteInfo', 'myUser', 'myUserPreferences', 'folderRoots']
  cache.modify({
    id: 'ROOT_QUERY',
    fields: (value, { fieldName, DELETE }) =>
      keep.includes(fieldName) || fieldName.startsWith('folderChildren')
        ? value
        : DELETE,
  })
}

const FoldersPage = () => {
  const { t } = useTranslation()
  const modeLabel = useModeLabel()
  const { data, loading, error } = useQuery<folderRoots>(FOLDER_ROOTS_QUERY, {
    fetchPolicy: 'cache-and-network',
  })
  const [pending, setPending] = useState<PendingChange | null>(null)
  const [busyPath, setBusyPath] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const [saveMode] = useMutation<setFolderMode, setFolderModeVariables>(
    SET_FOLDER_MODE_MUTATION,
    {
      refetchQueries: ['folderRoots', 'folderChildren'],
      awaitRefetchQueries: true,
      update: forgetChangedData,
    }
  )

  const apply = async (folder: FolderFields, mode: FolderMode | null) => {
    setBusyPath(folder.path)
    setMessage(null)
    try {
      const result = await saveMode({
        variables: { path: folder.path, mode },
      })
      const done = result.data?.setFolderMode
      const notes = [t('folders_page.saved', 'Saved.')]
      if (done?.scanStarted) {
        notes.push(
          t(
            'folders_page.scan_started',
            'A scan was started; the photos show again in a moment.'
          )
        )
      }
      if (done?.facesToDetect) {
        notes.push(
          t(
            'folders_page.faces_to_detect',
            '{{count}} photos are searched for faces in the background.',
            { count: done.facesToDetect }
          )
        )
      }
      setMessage(notes.join(' '))
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      setBusyPath(null)
    }
  }

  const context: FolderTreeContext = {
    busyPath,
    change: (folder, mode, inherited) => {
      const newMode = mode ?? inherited
      const losesPhotos =
        newMode == FolderMode.EXCLUDE &&
        folder.effectiveMode != FolderMode.EXCLUDE
      const losesFaces =
        newMode == FolderMode.NO_FACES &&
        folder.effectiveMode == FolderMode.NORMAL
      if (losesPhotos || losesFaces) {
        setPending({ folder, mode, newMode })
      } else {
        apply(folder, mode)
      }
    },
  }

  return (
    <Layout title={t('folders_page.title', 'Folders')}>
      <h1 className="text-2xl mb-2">{t('folders_page.title', 'Folders')}</h1>
      <p className="mb-4 text-gray-600 dark:text-gray-400 max-w-[720px]">
        {t(
          'folders_page.description',
          'Choose for each folder what Photoview does with it. Subfolders do the same unless you choose otherwise. Excluded folders stay on the disk, Photoview just leaves them out.'
        )}
      </p>
      {message && (
        <p
          className="mb-4 px-3 py-2 rounded bg-blue-50 text-blue-900 dark:bg-[#1b2a3a] dark:text-blue-100"
          role="status"
          data-testid="folders-message"
        >
          {message}
        </p>
      )}
      {error && <p className="text-red-600">{error.message}</p>}
      {loading && !data && <p>{t('general.loading.default', 'Loading...')}</p>}
      <ul className="max-w-[900px]">
        {data?.folderRoots.map(root => (
          <FolderRow
            key={root.path}
            folder={root}
            depth={0}
            inherited={FolderMode.NORMAL}
            context={context}
          />
        ))}
      </ul>
      <Modal
        open={pending != null}
        onClose={() => setPending(null)}
        title={
          pending?.newMode == FolderMode.EXCLUDE
            ? t('folders_page.confirm_exclude.title', 'Exclude folder')
            : t(
                'folders_page.confirm_no_faces.title',
                'Turn off face recognition'
              )
        }
        description={
          <span className="block max-w-[560px]">
            {pending?.newMode == FolderMode.EXCLUDE
              ? t(
                  'folders_page.confirm_exclude.description',
                  'Leave "{{path}}" and all its subfolders out of Photoview? Their photos disappear from Photoview, together with the faces found on them, favorites and shares. The files stay on the disk; set the folder back to show them again.',
                  { path: pending?.folder.path }
                )
              : t(
                  'folders_page.confirm_no_faces.description',
                  'Turn off face recognition for "{{path}}" and its subfolders? The faces found on their photos are removed; people without other photos disappear. The photos stay.',
                  { path: pending?.folder.path }
                )}
          </span>
        }
        actions={[
          {
            key: 'cancel',
            label: t('general.action.cancel', 'Cancel'),
            onClick: () => setPending(null),
          },
          {
            key: 'confirm',
            label: pending ? modeLabel(pending.newMode) : '',
            variant: 'negative',
            onClick: () => {
              if (pending) apply(pending.folder, pending.mode)
              setPending(null)
            },
          },
        ]}
      />
    </Layout>
  )
}

export default FoldersPage
