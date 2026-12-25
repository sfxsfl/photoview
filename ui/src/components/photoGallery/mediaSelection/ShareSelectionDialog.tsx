import React, { useState } from 'react'
import { useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import Modal from '../../../primitives/Modal'
import Dropdown from '../../../primitives/form/Dropdown'
import { SHARE_TARGETS_QUERY } from '../../sidebar/SharedWith'
import { sidebarShareTargets } from '../../sidebar/__generated__/sidebarShareTargets'
import { SHARE_MEDIA_LIST_MUTATION } from './selectionQueries'
import {
  shareMediaListWith,
  shareMediaListWithVariables,
} from './__generated__/shareMediaListWith'

type ShareSelectionDialogProps = {
  mediaIDs: string[]
  open: boolean
  onClose(): void
  /** after sharing, with the name of the group or user */
  onShared(target: string): void
}

/** Shares the marked photos with a group or a user of Photoview */
const ShareSelectionDialog = ({
  mediaIDs,
  open,
  onClose,
  onShared,
}: ShareSelectionDialogProps) => {
  const { t } = useTranslation()
  const [target, setTarget] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { data } = useQuery<sidebarShareTargets>(SHARE_TARGETS_QUERY, {
    skip: !open,
  })
  const [share, { loading }] = useMutation<
    shareMediaListWith,
    shareMediaListWithVariables
  >(SHARE_MEDIA_LIST_MUTATION)

  const groupLabel = (name: string) =>
    t('sidebar.shared_with.group', '{{name}} (group)', { name })
  const items = [
    ...(data?.shareTargets.groups ?? []).map(group => ({
      value: `group:${group.id}`,
      label: groupLabel(group.name),
    })),
    ...(data?.shareTargets.users ?? []).map(user => ({
      value: `user:${user.id}`,
      label: user.username,
    })),
  ]

  const submit = async () => {
    const [kind, id] = target.split(':')
    if (!id) return
    setError(null)
    try {
      await share({
        variables: {
          mediaIds: mediaIDs,
          groupId: kind === 'group' ? id : null,
          userId: kind === 'user' ? id : null,
        },
      })
      onShared(items.find(item => item.value === target)?.label ?? '')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('selection.share.title', 'Share')}
      description={t(
        'selection.share.description',
        'Show the {{count}} marked photos to a group or a user. They find them under "Shared with me".',
        { count: mediaIDs.length }
      )}
      actions={[
        {
          key: 'cancel',
          label: t('general.action.cancel', 'Cancel'),
          onClick: onClose,
        },
        {
          key: 'share',
          label: t('selection.share.start', 'Share'),
          variant: 'positive',
          onClick: () => {
            if (!loading) submit()
          },
        },
      ]}
    >
      <div className="min-w-[280px] max-w-md">
        <Dropdown
          className="w-full"
          aria-label={t('selection.share.target', 'Group or user')}
          selected={target}
          items={[
            {
              value: '',
              label: t('selection.share.choose', 'Choose group or user') + '…',
            },
            ...items,
          ]}
          setSelected={setTarget}
        />
        {error && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}

export default ShareSelectionDialog
