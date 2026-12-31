import React, { useState } from 'react'
import { useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import Layout from '../../components/layout/Layout'
import {
  MY_TAGS_QUERY,
  TAG_SHARE_GROUPS_QUERY,
  RECENT_TAGS_QUERY,
  SHARE_TAG_MUTATION,
  DELETE_TAG_MUTATION,
  RENAME_TAG_MUTATION,
} from '../../components/tags/tagQueries'
import {
  renameTag,
  renameTagVariables,
} from '../../components/tags/__generated__/renameTag'
import Modal, { ModalAction } from '../../primitives/Modal'
import {
  tagShareGroups,
  tagShareGroupsVariables,
  tagShareGroups_tagShareGroups,
} from '../../components/tags/__generated__/tagShareGroups'
import {
  deleteTag,
  deleteTagVariables,
} from '../../components/tags/__generated__/deleteTag'
import { tagLink } from '../../components/tags/TagInput'
import { myTags } from '../../components/tags/__generated__/myTags'
import {
  recentTags,
  recentTagsVariables,
} from '../../components/tags/__generated__/recentTags'
import {
  shareTag,
  shareTagVariables,
} from '../../components/tags/__generated__/shareTag'
import { TagInfoFields } from '../../components/tags/__generated__/TagInfoFields'

/** How many tags the page shows as the ones given last */
export const RECENT_TAGS = 10

/**
 * The tags matching the text: those starting with it first, then those
 * containing it, each A to Z as given.
 */
export const filterTags = <T extends { name: string }>(
  tags: T[],
  text: string
): T[] => {
  const key = text.trim().toLowerCase()
  if (key === '') return tags
  const starting = tags.filter(tag => tag.name.toLowerCase().startsWith(key))
  const containing = tags.filter(
    tag =>
      !tag.name.toLowerCase().startsWith(key) &&
      tag.name.toLowerCase().includes(key)
  )
  return [...starting, ...containing]
}

/** Who gave the tag: the user, others, or the files */
const TagOrigin = ({ tag }: { tag: TagInfoFields }) => {
  const { t } = useTranslation()
  const parts: string[] = []
  if (tag.own) parts.push(t('tags_page.origin.me', 'Me'))
  parts.push(...tag.sharedBy)
  if (tag.fromFile) parts.push(t('tags_page.origin.file', 'File'))
  return <>{parts.join(', ')}</>
}

/** Who sees the tag besides the user */
const TagSharing = ({ tag }: { tag: TagInfoFields }) => {
  const { t } = useTranslation()
  if (tag.sharedWith.length > 0) {
    return <>{tag.sharedWith.map(group => group.name).join(', ')}</>
  }
  if (tag.own) {
    return (
      <span className="text-gray-600 dark:text-gray-400">
        {t('tags_page.private', 'Private')}
      </span>
    )
  }
  if (tag.fromFile) {
    return (
      <span className="text-gray-600 dark:text-gray-400">
        {t('tags_page.everybody', 'Everybody who sees the photo')}
      </span>
    )
  }
  return <span className="text-gray-600 dark:text-gray-400">–</span>
}

/** What is about to be shared, for the question before */
type PendingShare = {
  group: tagShareGroups_tagShareGroups
  // sharing the tag itself, with the choice of only the tag
  withTag: boolean
}

/**
 * Share the user's tag with their groups: the tag, and the photos with it
 * the group does not see yet. Before showing photos it asks; the folders
 * stay as they are.
 */
const ShareTagGroups = ({ tag }: { tag: TagInfoFields }) => {
  const { t } = useTranslation()
  const { data, error: loadError } = useQuery<
    tagShareGroups,
    tagShareGroupsVariables
  >(TAG_SHARE_GROUPS_QUERY, {
    variables: { tag: tag.name },
    fetchPolicy: 'cache-and-network',
  })
  const [share, { loading, error }] = useMutation<shareTag, shareTagVariables>(
    SHARE_TAG_MUTATION,
    {
      refetchQueries: ['myTags', 'recentTags', 'tagShareGroups'],
      awaitRefetchQueries: true,
    }
  )
  const [pending, setPending] = useState<PendingShare | null>(null)
  const groups = data?.tagShareGroups ?? []

  const send = (groupID: string, shared: boolean, photos = false) =>
    share({
      variables: { tag: tag.name, userGroupId: groupID, shared, photos },
    })
      .then(() => setPending(null))
      .catch(() => undefined)

  if (data && groups.length === 0) {
    return (
      <p className="text-sm text-gray-600 dark:text-gray-400">
        {t('tags_page.no_groups', 'You are in no group to share it with.')}
      </p>
    )
  }

  const muted = 'text-xs text-gray-600 dark:text-gray-400'
  return (
    <div className="flex flex-col gap-2">
      {groups.map(item => {
        const name = item.group.name
        const offerPhotos = item.addablePhotos > 0 || item.photosShared
        return (
          <div key={item.group.id} data-testid="tag-share-group">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <label
                className="flex items-center gap-1"
                title={
                  item.tagSharedAlways
                    ? t(
                        'tags_page.shared_always',
                        '{{group}} sees the tags of admins in it anyway.',
                        { group: name }
                      )
                    : undefined
                }
              >
                <input
                  type="checkbox"
                  disabled={loading || item.tagSharedAlways}
                  checked={item.tagShared}
                  onChange={event => {
                    if (!event.target.checked) send(item.group.id, false)
                    else if (item.addablePhotos > 0)
                      setPending({ group: item, withTag: true })
                    else send(item.group.id, true)
                  }}
                />
                {t('tags_page.share_with', 'Share with {{group}}', {
                  group: name,
                })}
              </label>
              {offerPhotos && (
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    disabled={loading}
                    checked={item.photosShared}
                    onChange={event => {
                      if (event.target.checked)
                        setPending({ group: item, withTag: false })
                      else send(item.group.id, true, false)
                    }}
                  />
                  {t('tags_page.share_photos', 'Show the photos to {{group}}', {
                    group: name,
                  })}
                </label>
              )}
              <span className={muted} data-testid="tag-share-visible">
                {t(
                  'tags_page.group_sees',
                  '{{group}} sees {{visible}} of {{count}} photos',
                  {
                    group: name,
                    visible: item.visiblePhotos,
                    count: item.photos,
                  }
                )}
              </span>
            </div>
          </div>
        )
      })}
      {(error || loadError) && (
        <span role="alert" className="text-sm text-red-600">
          {(error || loadError)?.message}
        </span>
      )}
      {pending && (
        <SharePhotosQuestion
          tag={tag}
          pending={pending}
          loading={loading}
          onCancel={() => setPending(null)}
          onTagOnly={() => send(pending.group.group.id, true, false)}
          onPhotos={() => send(pending.group.group.id, true, true)}
        />
      )}
    </div>
  )
}

/** Asks before the photos with the tag are shown to the group */
const SharePhotosQuestion = ({
  tag,
  pending,
  loading,
  onCancel,
  onTagOnly,
  onPhotos,
}: {
  tag: TagInfoFields
  pending: PendingShare
  loading: boolean
  onCancel: () => void
  onTagOnly: () => void
  onPhotos: () => void
}) => {
  const { t } = useTranslation()
  const item = pending.group
  const group = item.group.name
  const actions: ModalAction[] = [
    {
      key: 'cancel',
      label: t('general.action.cancel', 'Cancel'),
      onClick: onCancel,
    },
  ]
  if (pending.withTag) {
    actions.push({
      key: 'tag-only',
      label: t('tags_page.share_tag_only', 'Share the tag only'),
      disabled: loading,
      onClick: onTagOnly,
    })
  }
  actions.push({
    key: 'photos',
    label: pending.withTag
      ? t('tags_page.share_tag_and_photos', 'Share tag and photos')
      : t('tags_page.share_photos_confirm', 'Show the photos'),
    variant: 'positive',
    disabled: loading,
    onClick: onPhotos,
  })
  return (
    <Modal
      open
      onClose={onCancel}
      title={t(
        'tags_page.share_photos_title',
        'Show the photos with "{{tag}}" to {{group}}?',
        { tag: tag.name, group }
      )}
      description={
        <>
          <span className="block">
            {t(
              'tags_page.share_photos_now',
              '{{group}} sees {{visible}} of the {{photos}} photos with this tag so far. With them shared, {{group}} sees {{count}} photos more.',
              {
                group,
                visible: item.visiblePhotos,
                photos: item.photos,
                count: item.addablePhotos,
              }
            )}
          </span>
          <span className="block mt-2">
            {t(
              'tags_page.share_photos_only',
              'Only these photos are shown, the folders stay as they are. When the tag is deleted, no longer shared or taken from a photo, the photo is hidden again. Photos you give the tag later are shown too.'
            )}
          </span>
          {item.hiddenPhotos > 0 && (
            <span className="block mt-2">
              {t(
                'tags_page.share_photos_hidden',
                '{{count}} photos lie in folders of other users and stay hidden.',
                { count: item.hiddenPhotos }
              )}
            </span>
          )}
        </>
      }
      actions={actions}
    />
  )
}

/**
 * Deletes the tag after asking: it is taken away from the photos, which stay
 * where they are, as they are.
 */
const DeleteTagButton = ({ tag }: { tag: TagInfoFields }) => {
  const { t } = useTranslation()
  const [asking, setAsking] = useState(false)
  const [remove, { loading, error }] = useMutation<
    deleteTag,
    deleteTagVariables
  >(DELETE_TAG_MUTATION, {
    refetchQueries: ['myTags', 'recentTags', 'tagSuggestions'],
    awaitRefetchQueries: true,
  })
  const label = t('tags_page.delete', 'Delete tag {{name}}', {
    name: tag.name,
  })
  // what goes: the user's own, and for an admin the one of the files
  const others = tag.sharedBy.length > 0
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={label}
        disabled={loading}
        onClick={() => setAsking(true)}
        className="p-1 rounded text-gray-500 hover:text-red-600 hover:bg-gray-100 dark:hover:bg-dark-bg2 disabled:opacity-40"
      >
        <svg
          viewBox="0 0 24 24"
          className="w-5 h-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6" />
        </svg>
      </button>
      <Modal
        open={asking}
        onClose={() => setAsking(false)}
        title={t('tags_page.delete_title', 'Delete the tag "{{name}}"?', {
          name: tag.name,
        })}
        description={
          <>
            <span className="block">
              {t(
                'tags_page.delete_description',
                'The tag is taken away from the photos. The photos stay where they are, and their files are not changed.'
              )}
            </span>
            {tag.fromFile && (
              <span className="block mt-2">
                {t(
                  'tags_page.delete_from_file',
                  'It was read from the keywords in the files: Photoview will not read it again from them, the keywords in the files stay.'
                )}
              </span>
            )}
            {others && (
              <span className="block mt-2">
                {t(
                  'tags_page.delete_others_stay',
                  'The same tag of {{users}} stays.',
                  { users: tag.sharedBy.join(', ') }
                )}
              </span>
            )}
            {error && (
              <span role="alert" className="block mt-2 text-red-600">
                {error.message}
              </span>
            )}
          </>
        }
        actions={[
          {
            key: 'cancel',
            label: t('general.action.cancel', 'Cancel'),
            onClick: () => setAsking(false),
          },
          {
            key: 'delete',
            label: t('tags_page.delete_confirm', 'Delete tag'),
            variant: 'negative',
            disabled: loading,
            onClick: () => {
              remove({ variables: { tag: tag.name } })
                .then(() => setAsking(false))
                .catch(() => undefined)
            },
          },
        ]}
      />
    </>
  )
}

/** The pencil that starts renaming the tag */
const RenameTagButton = ({
  tag,
  onClick,
}: {
  tag: TagInfoFields
  onClick: () => void
}) => {
  const { t } = useTranslation()
  const label = t('tags_page.rename', 'Rename tag {{name}}', {
    name: tag.name,
  })
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="p-1 rounded text-gray-500 hover:text-blue-700 hover:bg-gray-100 dark:hover:text-blue-300 dark:hover:bg-dark-bg2"
    >
      <svg
        viewBox="0 0 24 24"
        className="w-5 h-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden
      >
        <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
      </svg>
    </button>
  )
}

/**
 * The tag's name to edit, in its row: Enter saves, Escape stops. Groups it is
 * shared with see the new name; the same tag of others and the keywords in
 * the files stay.
 */
const RenameTagField = ({
  tag,
  onDone,
}: {
  tag: TagInfoFields
  onDone: () => void
}) => {
  const { t } = useTranslation()
  const [name, setName] = useState(tag.name)
  const [rename, { loading, error }] = useMutation<
    renameTag,
    renameTagVariables
  >(RENAME_TAG_MUTATION, {
    refetchQueries: ['myTags', 'recentTags', 'tagSuggestions', 'mediaTags'],
    awaitRefetchQueries: true,
  })
  const newName = name.trim().replace(/\s+/g, ' ')
  const changed = newName !== '' && newName !== tag.name
  const save = () => {
    if (!changed) {
      if (newName !== '') onDone()
      return
    }
    rename({ variables: { tag: tag.name, name: newName } })
      .then(onDone)
      .catch(() => undefined)
  }
  const hint = 'block text-xs text-gray-600 dark:text-gray-400 mt-1'
  return (
    <div>
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={name}
          autoFocus
          maxLength={60}
          disabled={loading}
          onChange={e => setName(e.target.value)}
          onFocus={e => e.currentTarget.select()}
          onKeyDown={e => {
            if (e.key === 'Enter') save()
            if (e.key === 'Escape') onDone()
          }}
          aria-label={t('tags_page.rename_field', 'New name of {{name}}', {
            name: tag.name,
          })}
          className="w-full min-w-[10rem] px-2 py-0.5 rounded border border-blue-300 focus:outline-none dark:bg-dark-input-bg dark:border-dark-input-border dark:text-dark-input-text"
        />
        <button
          type="button"
          disabled={loading || !changed}
          onClick={save}
          className="text-sm text-blue-700 dark:text-blue-300 hover:underline disabled:opacity-40 disabled:no-underline"
        >
          {t('tags_page.rename_save', 'Save')}
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={onDone}
          className="text-sm text-gray-600 dark:text-gray-400 hover:underline"
        >
          {t('general.action.cancel', 'Cancel')}
        </button>
      </div>
      {tag.own && tag.sharedWith.length > 0 && (
        <span className={hint}>
          {t(
            'tags_page.rename_shared',
            '{{groups}} will see the new name too.',
            { groups: tag.sharedWith.map(group => group.name).join(', ') }
          )}
        </span>
      )}
      {tag.fromFile && (
        <span className={hint}>
          {t(
            'tags_page.rename_from_file',
            'The keywords in the files stay; Photoview reads them under the new name.'
          )}
        </span>
      )}
      {tag.sharedBy.length > 0 && (
        <span className={hint}>
          {t(
            'tags_page.rename_others_stay',
            'The same tag of {{users}} keeps its name.',
            { users: tag.sharedBy.join(', ') }
          )}
        </span>
      )}
      {error && (
        <span role="alert" className="block text-sm text-red-600 mt-1">
          {error.message}
        </span>
      )}
    </div>
  )
}

/** One tag: a link to its photos, how many, who gave it and who sees it */
const TagRow = ({ tag }: { tag: TagInfoFields }) => {
  const { t } = useTranslation()
  const [sharing, setSharing] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const cell = 'py-2 pr-4 align-middle'
  return (
    <>
      <tr
        className="border-b border-gray-100 dark:border-dark-border"
        data-testid="tag-row"
      >
        <td className={cell}>
          {renaming ? (
            <RenameTagField tag={tag} onDone={() => setRenaming(false)} />
          ) : (
            <Link
              to={tagLink(tag.name)}
              className="inline-block rounded-full bg-blue-50 text-blue-900 dark:bg-[#1f2a37] dark:text-blue-100 px-3 py-0.5 hover:underline"
            >
              {tag.name}
            </Link>
          )}
        </td>
        <td
          className={`${cell} text-right tabular-nums`}
          data-testid="tag-count"
        >
          {tag.count}
        </td>
        <td className={cell} data-testid="tag-origin">
          <TagOrigin tag={tag} />
        </td>
        <td className={cell} data-testid="tag-shared-with">
          <div className="flex flex-wrap items-center gap-x-3">
            <TagSharing tag={tag} />
            {tag.canShare && (
              <button
                type="button"
                className="text-sm text-blue-700 dark:text-blue-300 hover:underline"
                aria-expanded={sharing}
                onClick={() => setSharing(!sharing)}
              >
                {t('tags_page.share', 'Share…')}
              </button>
            )}
          </div>
        </td>
        <td className="py-2 text-right w-20 whitespace-nowrap">
          {tag.canDelete && !renaming && (
            <RenameTagButton tag={tag} onClick={() => setRenaming(true)} />
          )}
          {tag.canDelete && <DeleteTagButton tag={tag} />}
        </td>
      </tr>
      {sharing && (
        <tr className="border-b border-gray-100 dark:border-dark-border">
          <td colSpan={5} className="pb-3 pl-3">
            <ShareTagGroups tag={tag} />
          </td>
        </tr>
      )}
    </>
  )
}

/**
 * The tags the user sees. The search field searches tags only: once it has
 * the focus all of them are listed A to Z, and what is typed filters them.
 * Before, the tags given last.
 */
const TagsPage = () => {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [listAll, setListAll] = useState(false)

  const recent = useQuery<recentTags, recentTagsVariables>(RECENT_TAGS_QUERY, {
    variables: { limit: RECENT_TAGS },
  })
  const all = useQuery<myTags>(MY_TAGS_QUERY, { skip: !listAll })

  const showAll = listAll || text.trim() !== ''
  const tags = showAll
    ? filterTags(all.data?.myTags ?? [], text)
    : recent.data?.recentTags ?? []
  const loading = showAll ? all.loading : recent.loading

  return (
    <Layout title={t('tags_page.title', 'Tags')}>
      <div className="max-w-3xl">
        <input
          type="search"
          value={text}
          onFocus={() => setListAll(true)}
          onChange={e => {
            setText(e.target.value)
            setListAll(true)
          }}
          onKeyDown={e => {
            if (e.key === 'Escape') {
              setText('')
              setListAll(false)
              e.currentTarget.blur()
            }
          }}
          placeholder={t('tags_page.search', 'Search tags')}
          aria-label={t('tags_page.search', 'Search tags')}
          data-testid="tags-search"
          className="w-full px-3 py-2 rounded border border-gray-200 focus:outline-none focus:border-blue-300 dark:bg-dark-input-bg dark:border-dark-input-border dark:text-dark-input-text"
        />
        <div className="flex items-center justify-between mt-4 mb-1">
          <h2 className="font-semibold text-lg">
            {showAll
              ? t('tags_page.all', 'All tags (A–Z)')
              : t('tags_page.recent', 'Recently used')}
          </h2>
          {showAll && (
            <button
              type="button"
              className="text-sm text-blue-700 dark:text-blue-300 hover:underline"
              onClick={() => {
                setText('')
                setListAll(false)
              }}
            >
              {t('tags_page.show_recent', 'Show recently used')}
            </button>
          )}
        </div>
        {!loading && tags.length === 0 && (
          <p className="text-gray-600 dark:text-gray-400" role="status">
            {showAll && text.trim() !== ''
              ? t('tags_page.none_found', 'No tag matches "{{text}}".', {
                  text: text.trim(),
                })
              : t(
                  'tags_page.none',
                  'No tags yet. Give photos tags in their info panel, or mark several photos and choose Tags.'
                )}
          </p>
        )}
        {tags.length > 0 && (
          <table
            className="w-full text-left"
            data-testid={showAll ? 'all-tags' : 'recent-tags'}
          >
            <thead>
              <tr className="border-b border-gray-200 dark:border-dark-border text-sm text-gray-600 dark:text-gray-400">
                <th className="py-2 pr-4 font-semibold">
                  {t('tags_page.column.tag', 'Tag')}
                </th>
                <th className="py-2 pr-4 font-semibold text-right">
                  {t('tags_page.column.photos', 'Photos')}
                </th>
                <th className="py-2 pr-4 font-semibold">
                  {t('tags_page.column.from', 'From')}
                </th>
                <th className="py-2 pr-4 font-semibold">
                  {t('tags_page.column.shared_with', 'Shared with')}
                </th>
                <th className="py-2">
                  <span className="sr-only">
                    {t('tags_page.column.actions', 'Rename or delete')}
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {tags.map(tag => (
                <TagRow key={tag.name} tag={tag} />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Layout>
  )
}

export default TagsPage
