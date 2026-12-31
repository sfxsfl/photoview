import React, { useState } from 'react'
import { useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import Layout from '../../components/layout/Layout'
import {
  MY_TAGS_QUERY,
  TAG_SHARE_TARGETS_QUERY,
  RECENT_TAGS_QUERY,
  SHARE_TAG_MUTATION,
  DELETE_TAG_MUTATION,
  RENAME_TAG_MUTATION,
} from '../../components/tags/tagQueries'
import {
  renameTag,
  renameTagVariables,
} from '../../components/tags/__generated__/renameTag'
import Modal from '../../primitives/Modal'
import {
  tagShareTargets,
  tagShareTargetsVariables,
  tagShareTargets_tagShareTargets,
} from '../../components/tags/__generated__/tagShareTargets'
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
  const names = [
    ...tag.sharedWith.map(group => group.name),
    ...tag.sharedWithUsers.map(user => user.username),
  ]
  if (names.length > 0) {
    return <>{names.join(', ')}</>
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

/** A group or user the tag can be shared with */
type Target = tagShareTargets_tagShareTargets

const targetName = (target: Target) =>
  target.group?.name ?? target.user?.username ?? ''

/**
 * Share the user's tag with groups and users, one checkbox each. Sharing the
 * tag shares its photos: the group or user then sees all photos with it that
 * lie in the user's folders, the folders stay as they are.
 */
const ShareTagTargets = ({ tag }: { tag: TagInfoFields }) => {
  const { t } = useTranslation()
  const { data, error: loadError } = useQuery<
    tagShareTargets,
    tagShareTargetsVariables
  >(TAG_SHARE_TARGETS_QUERY, {
    variables: { tag: tag.name },
    fetchPolicy: 'cache-and-network',
  })
  const [share, { loading, error }] = useMutation<shareTag, shareTagVariables>(
    SHARE_TAG_MUTATION,
    {
      refetchQueries: [
        'myTags',
        'recentTags',
        'tagShareTargets',
        'myTagShares',
      ],
      awaitRefetchQueries: true,
    }
  )
  const targets = data?.tagShareTargets ?? []
  const groups = targets.filter(target => target.group)
  const users = targets.filter(target => target.user)

  const toggle = (target: Target, shared: boolean) =>
    share({
      variables: {
        tag: tag.name,
        userGroupId: target.group?.id ?? null,
        userId: target.user?.id ?? null,
        shared,
      },
    }).catch(() => undefined)

  const muted = 'text-xs text-gray-600 dark:text-gray-400'
  const row = (target: Target) => {
    const name = targetName(target)
    return (
      <div
        key={`${target.group ? 'group' : 'user'}-${
          target.group?.id ?? target.user?.id ?? ''
        }`}
        className="flex flex-wrap items-baseline gap-x-3 text-sm"
        data-testid="tag-share-target"
      >
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            disabled={loading}
            checked={target.shared}
            onChange={event => toggle(target, event.target.checked)}
          />
          {t('tags_page.share_with', 'Share with {{group}}', { group: name })}
        </label>
        <span className={muted}>
          {target.shared || target.addablePhotos === 0
            ? t(
                'tags_page.target_sees',
                'sees {{visible}} of {{count}} photos',
                { visible: target.visiblePhotos, count: target.photos }
              )
            : t(
                'tags_page.target_would_see',
                'sees {{visible}} of {{count}} photos, shared all {{all}}',
                {
                  visible: target.visiblePhotos,
                  count: target.photos,
                  all: target.visiblePhotos + target.addablePhotos,
                }
              )}
        </span>
        {target.shared && target.hiddenPhotos > 0 && (
          <span className={muted}>
            {t(
              'tags_page.target_hidden',
              '{{count}} photos lie in folders of other users and stay hidden',
              { count: target.hiddenPhotos }
            )}
          </span>
        )}
      </div>
    )
  }

  const heading = 'text-xs font-semibold text-gray-600 dark:text-gray-400 mt-1'
  return (
    <div className="flex flex-col gap-1">
      <span className={muted}>
        {t(
          'tags_page.share_explained',
          'Sharing the tag shares its photos too; the folders stay as they are.'
        )}
      </span>
      {groups.length > 0 && (
        <>
          <span className={heading}>{t('tags_page.groups', 'Groups')}</span>
          {groups.map(row)}
        </>
      )}
      {users.length > 0 && (
        <>
          <span className={heading}>{t('tags_page.users', 'Users')}</span>
          {users.map(row)}
        </>
      )}
      {(error || loadError) && (
        <span role="alert" className="text-sm text-red-600">
          {(error || loadError)?.message}
        </span>
      )}
    </div>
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
      {tag.own && tag.sharedWith.length + tag.sharedWithUsers.length > 0 && (
        <span className={hint}>
          {t(
            'tags_page.rename_shared',
            '{{groups}} will see the new name too.',
            {
              groups: [
                ...tag.sharedWith.map(group => group.name),
                ...tag.sharedWithUsers.map(user => user.username),
              ].join(', '),
            }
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
            <ShareTagTargets tag={tag} />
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
