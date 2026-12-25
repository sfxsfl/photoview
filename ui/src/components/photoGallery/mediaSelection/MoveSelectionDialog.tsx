import React, { useState } from 'react'
import { useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import Modal from '../../../primitives/Modal'
import { TextField } from '../../../primitives/form/Input'
import {
  MOVE_MEDIA_MUTATION,
  MOVE_TARGET_FOLDERS_QUERY,
} from './selectionQueries'
import { moveTargetFolders } from './__generated__/moveTargetFolders'
import {
  moveMedia,
  moveMediaVariables,
  moveMedia_moveMedia,
} from './__generated__/moveMedia'
import { Radio } from './ExportDialog'

type MoveSelectionDialogProps = {
  mediaIDs: string[]
  open: boolean
  onClose(): void
  /** after moving, with the result and the name of the folder */
  onMoved(result: moveMedia_moveMedia, folder: string): void
}

/** Moves the files of the marked photos into another folder on disk */
const MoveSelectionDialog = ({
  mediaIDs,
  open,
  onClose,
  onMoved,
}: MoveSelectionDialogProps) => {
  const { t } = useTranslation()
  const [filter, setFilter] = useState('')
  const [target, setTarget] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { data, loading: loadingFolders } = useQuery<moveTargetFolders>(
    MOVE_TARGET_FOLDERS_QUERY,
    { skip: !open, fetchPolicy: 'cache-and-network' }
  )
  const [move, { loading }] = useMutation<moveMedia, moveMediaVariables>(
    MOVE_MEDIA_MUTATION
  )

  const folders = (data?.uploadFolders ?? []).filter(folder =>
    folder.label.toLowerCase().includes(filter.trim().toLowerCase())
  )

  const submit = async () => {
    if (!target) return
    setError(null)
    try {
      const result = await move({
        variables: { mediaIds: mediaIDs, albumId: target },
      })
      const folder =
        data?.uploadFolders.find(f => f.album.id === target)?.label ?? ''
      if (result.data) onMoved(result.data.moveMedia, folder)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('selection.move.title', 'Move')}
      description={t(
        'selection.move.description',
        'Move the files of the {{count}} marked photos into another folder. Files of the same name are never overwritten.',
        { count: mediaIDs.length }
      )}
      actions={[
        {
          key: 'cancel',
          label: t('general.action.cancel', 'Cancel'),
          onClick: onClose,
        },
        {
          key: 'move',
          label: loading
            ? t('selection.move.moving', 'Moving…')
            : t('selection.move.start', 'Move here'),
          variant: 'positive',
          onClick: () => {
            if (!loading) submit()
          },
        },
      ]}
    >
      <div className="min-w-[280px] w-[min(32rem,calc(100vw-48px))] text-sm">
        <TextField
          fullWidth
          aria-label={t('selection.move.filter', 'Find folder')}
          placeholder={t('selection.move.filter', 'Find folder')}
          value={filter}
          onChange={e => setFilter(e.target.value)}
        />
        <div
          className="mt-2 max-h-[45vh] overflow-y-auto border rounded px-2 dark:border-dark-border"
          role="radiogroup"
          aria-label={t('selection.move.folder', 'Target folder')}
        >
          {loadingFolders && !data && (
            <p className="py-2 text-gray-500">
              {t('general.loading.default', 'Loading...')}
            </p>
          )}
          {data && folders.length === 0 && (
            <p className="py-2 text-gray-500">
              {t('selection.move.no_folders', 'No folder found')}
            </p>
          )}
          {folders.map(folder => (
            <Radio
              key={folder.album.id}
              name="move-target"
              checked={target === folder.album.id}
              onChange={() => setTarget(folder.album.id)}
              label={folder.label}
            />
          ))}
        </div>
        {error && (
          <p role="alert" className="mt-2 text-red-600">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}

export default MoveSelectionDialog
