import React, { useState } from 'react'
import { useMutation } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import Modal from '../../primitives/Modal'
import TagInput, { TagChip } from './TagInput'
import {
  ADD_MEDIA_TAGS_MUTATION,
  REMOVE_MEDIA_TAG_MUTATION,
} from './tagQueries'
import {
  addMediaTags,
  addMediaTagsVariables,
} from './__generated__/addMediaTags'
import {
  removeMediaTag,
  removeMediaTagVariables,
} from './__generated__/removeMediaTag'

type TagSelectionDialogProps = {
  mediaIDs: string[]
  /**
   * the tags of the marked photos, with how many of them have each and
   * whether the user may take them away
   */
  tags: { name: string; count: number; canRemove: boolean }[]
  open: boolean
  onClose(): void
}

/**
 * Adds the user's tags to all marked photos, or removes theirs from all; the
 * tags of others only show.
 */
const TagSelectionDialog = ({
  mediaIDs,
  tags,
  open,
  onClose,
}: TagSelectionDialogProps) => {
  const { t } = useTranslation()
  const [error, setError] = useState<string | null>(null)
  const options = {
    onError: (e: Error) => setError(e.message),
    onCompleted: () => setError(null),
    // the counts of the dialog and the suggestions
    refetchQueries: ['mediaSelectionInfo', 'tagSuggestions'],
    awaitRefetchQueries: true,
  }
  const [add, { loading: adding }] = useMutation<
    addMediaTags,
    addMediaTagsVariables
  >(ADD_MEDIA_TAGS_MUTATION, options)
  const [remove, { loading: removing }] = useMutation<
    removeMediaTag,
    removeMediaTagVariables
  >(REMOVE_MEDIA_TAG_MUTATION, options)
  const busy = adding || removing

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('tags.selection.title', 'Tags')}
      description={t(
        'tags.selection.description',
        'Add a tag to the {{count}} marked photos, or remove one of yours from all of them.',
        { count: mediaIDs.length }
      )}
      actions={[
        {
          key: 'done',
          label: t('tags.selection.done', 'Done'),
          variant: 'positive',
          onClick: onClose,
        },
      ]}
    >
      <div className="min-w-[280px] w-[min(32rem,calc(100vw-48px))] text-sm">
        <TagInput
          disabled={busy}
          exclude={tags
            .filter(tag => tag.count === mediaIDs.length)
            .map(tag => tag.name)}
          onAdd={tag => add({ variables: { mediaIds: mediaIDs, tags: [tag] } })}
        />
        {tags.length > 0 ? (
          <ul
            className="flex flex-wrap gap-2 mt-3"
            aria-label={t('tags.title', 'Tags')}
          >
            {tags.map(tag => (
              <TagChip
                key={tag.name}
                name={tag.name}
                detail={
                  tag.count === mediaIDs.length
                    ? t('tags.selection.all', 'all')
                    : t('tags.selection.some', '{{count}} of {{total}}', {
                        count: tag.count,
                        total: mediaIDs.length,
                      })
                }
                disabled={busy}
                onRemove={
                  tag.canRemove
                    ? () =>
                        remove({
                          variables: { mediaIds: mediaIDs, tag: tag.name },
                        })
                    : undefined
                }
              />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-gray-500">
            {t('tags.selection.none', 'The marked photos have no tags yet.')}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-red-600">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}

export default TagSelectionDialog
