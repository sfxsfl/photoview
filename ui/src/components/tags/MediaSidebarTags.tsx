import React, { useState } from 'react'
import { useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { authToken } from '../../helpers/authentication'
import TagInput, { TagChip, tagLink } from './TagInput'
import {
  ADD_MEDIA_TAGS_MUTATION,
  MEDIA_TAGS_QUERY,
  REMOVE_MEDIA_TAG_MUTATION,
} from './tagQueries'
import { mediaTags, mediaTagsVariables } from './__generated__/mediaTags'
import {
  addMediaTags,
  addMediaTagsVariables,
} from './__generated__/addMediaTags'
import {
  removeMediaTag,
  removeMediaTagVariables,
} from './__generated__/removeMediaTag'

/**
 * The tags of a photo the user sees in its sidebar, links to their photos.
 * Everybody adds their own; they take away only theirs, and an admin those
 * read from the file.
 */
const MediaSidebarTags = ({ mediaID }: { mediaID: string }) => {
  const { t } = useTranslation()
  const [error, setError] = useState<string | null>(null)
  const { data } = useQuery<mediaTags, mediaTagsVariables>(MEDIA_TAGS_QUERY, {
    variables: { id: mediaID },
    skip: !authToken(),
  })
  const onError = (e: Error) => setError(e.message)
  const [add, { loading: adding }] = useMutation<
    addMediaTags,
    addMediaTagsVariables
  >(ADD_MEDIA_TAGS_MUTATION, {
    onError,
    onCompleted: () => setError(null),
    refetchQueries: ['tagSuggestions', 'myTags', 'recentTags'],
  })
  const [remove, { loading: removing }] = useMutation<
    removeMediaTag,
    removeMediaTagVariables
  >(REMOVE_MEDIA_TAG_MUTATION, {
    onError,
    onCompleted: () => setError(null),
    refetchQueries: ['tagSuggestions', 'myTags', 'recentTags'],
  })

  const media = data?.media
  if (!media || (media.tags.length === 0 && !media.canEditTags)) return null
  const busy = adding || removing

  return (
    <div className="mx-4 my-4" data-testid="sidebar-tags">
      <h2 className="uppercase text-xs text-gray-900 dark:text-gray-200 font-semibold mb-2">
        {t('tags.title', 'Tags')}
      </h2>
      {media.tags.length > 0 && (
        <ul className="flex flex-wrap gap-2 mb-2">
          {media.tagInfos.map(tag => (
            <TagChip
              key={tag.name}
              name={tag.name}
              link={tagLink(tag.name)}
              disabled={busy}
              onRemove={
                tag.canRemove
                  ? () =>
                      remove({
                        variables: { mediaIds: [media.id], tag: tag.name },
                      })
                  : undefined
              }
            />
          ))}
        </ul>
      )}
      {media.canEditTags && (
        <TagInput
          disabled={busy}
          exclude={media.tags}
          onAdd={tag =>
            add({ variables: { mediaIds: [media.id], tags: [tag] } })
          }
        />
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}

export default MediaSidebarTags
