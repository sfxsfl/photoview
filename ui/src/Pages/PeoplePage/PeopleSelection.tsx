import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { ApolloCache, Reference, useMutation } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import Modal from '../../primitives/Modal'
import { Button } from '../../primitives/form/Input'
import AddToPersonCollectionModal from '../PersonCollectionPage/AddToPersonCollectionModal'
import FaceCircleImage from './FaceCircleImage'
import OwnerGroupBadge from './OwnerGroupBadge'
import { useNavigate } from 'react-router-dom'
import { LINK_FACE_GROUPS_MUTATION } from './personPublishQueries'
import {
  linkFaceGroups,
  linkFaceGroupsVariables,
} from './__generated__/linkFaceGroups'
import {
  MERGE_SELECTED_PEOPLE_MUTATION,
  SET_FACE_GROUPS_HIDDEN_MUTATION,
} from './peopleQueries'
import { myFaces_myFaceGroups } from './__generated__/myFaces'
import {
  setFaceGroupsHidden,
  setFaceGroupsHiddenVariables,
} from './__generated__/setFaceGroupsHidden'
import {
  mergeSelectedPeople,
  mergeSelectedPeopleVariables,
} from './__generated__/mergeSelectedPeople'

export type Person = myFaces_myFaceGroups

/**
 * The persons marked on the people page: a click on the check, or a click
 * with Ctrl, marks one; Shift marks all from the last one marked.
 */
export const usePeopleSelection = (ids: string[]) => {
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const anchor = useRef<string | null>(null)

  // forget persons no longer listed, e.g. merged or hidden
  useEffect(() => {
    setSelected(old => {
      const listed = new Set(ids)
      const kept = [...old].filter(id => listed.has(id))
      return kept.length === old.size ? old : new Set(kept)
    })
  }, [ids.join(',')])

  const toggle = useCallback(
    (id: string, range: boolean) => {
      // read before the update runs: it may run after the anchor moved
      const from = anchor.current === null ? -1 : ids.indexOf(anchor.current)
      const to = ids.indexOf(id)
      anchor.current = id
      setSelected(old => {
        const next = new Set(old)
        if (range && from >= 0 && to >= 0) {
          const [a, b] = from < to ? [from, to] : [to, from]
          for (let i = a; i <= b; i++) next.add(ids[i])
        } else if (next.has(id)) {
          next.delete(id)
        } else {
          next.add(id)
        }
        return next
      })
    },
    [ids]
  )

  const clear = useCallback(() => {
    setSelected(new Set())
    anchor.current = null
  }, [])
  const selectAll = useCallback(() => setSelected(new Set(ids)), [ids])
  const selectOnly = useCallback((id: string) => {
    setSelected(new Set([id]))
    anchor.current = id
  }, [])

  return { selected, toggle, clear, selectAll, selectOnly }
}

/** Takes the persons out of every cached list of the people page */
const removeFromLists = (cache: ApolloCache<unknown>, ids: string[]) => {
  cache.modify({
    fields: {
      myFaceGroups(existing: readonly Reference[] = [], { readField }) {
        return existing.filter(
          ref => !ids.includes(readField<string>('id', ref) ?? '')
        )
      },
    },
  })
}

/** The owner of all persons: undefined when they belong to different ones */
const commonOwner = (persons: Person[]) => {
  const owners = new Set(persons.map(p => p.ownerGroupName ?? null))
  return owners.size === 1 ? [...owners][0] : undefined
}

/** The person the others are merged into: a named one with the most photos */
export const mergeTarget = (persons: Person[]) =>
  [...persons].sort(
    (a, b) =>
      Number(!!b.label) - Number(!!a.label) ||
      b.imageFaceCount - a.imageFaceCount
  )[0]

export type PeopleAction = {
  key: string
  label: string
  run(): void
  disabled?: boolean
  hint?: string
}

type PeopleActionsArgs = {
  persons: Person[]
  /** the page lists the hidden persons: the action shows them again */
  showingHidden: boolean
  onDone(): void
}

/** What can be done with the marked persons, and the dialogs for it */
export const usePeopleActions = ({
  persons,
  showingHidden,
  onDone,
}: PeopleActionsArgs) => {
  const { t } = useTranslation()
  const [mergeOpen, setMergeOpen] = useState(false)
  const [collectionOpen, setCollectionOpen] = useState(false)
  const [crossOpen, setCrossOpen] = useState(false)
  const [notice, setNotice] = useState<{
    text: string
    undo?: () => void
  } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [setHidden] = useMutation<
    setFaceGroupsHidden,
    setFaceGroupsHiddenVariables
  >(SET_FACE_GROUPS_HIDDEN_MUTATION)

  const ids = persons.map(p => p.id)
  const owner = commonOwner(persons)

  const hide = async (hideIDs: string[], hidden: boolean, undoable = true) => {
    setError(null)
    try {
      await setHidden({
        variables: { ids: hideIDs, hidden },
        update: cache => removeFromLists(cache, hideIDs),
        refetchQueries: undoable ? [] : ['myFaces'],
      })
      onDone()
      if (!undoable) {
        setNotice(null)
        return
      }
      setNotice({
        text: hidden
          ? t('people_page.marked.hidden_done', '{{count}} people hidden', {
              count: hideIDs.length,
            })
          : t('people_page.marked.shown_done', '{{count}} people shown again', {
              count: hideIDs.length,
            }),
        undo: () => hide(hideIDs, !hidden, false),
      })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const mixedOwners = t(
    'people_page.marked.mixed_owners',
    'The people come from photos of different owners (your own, a group): mark only people of one'
  )

  // a person of the user's own photos and one of a group's
  const crossPair =
    persons.length === 2 && persons.filter(p => !p.ownerGroupName).length === 1
      ? {
          own: persons.find(p => !p.ownerGroupName) as Person,
          group: persons.find(p => !!p.ownerGroupName) as Person,
        }
      : null

  const actions: PeopleAction[] = [
    {
      key: 'merge',
      label: t('people_page.marked.merge', 'Merge'),
      run: () => (crossPair ? setCrossOpen(true) : setMergeOpen(true)),
      disabled: persons.length < 2 || (owner === undefined && !crossPair),
      hint:
        persons.length >= 2 && owner === undefined && !crossPair
          ? mixedOwners
          : undefined,
    },
    {
      key: 'hide',
      label: showingHidden
        ? t('people_page.marked.show', 'Show again')
        : t('people_page.marked.hide', 'Hide'),
      run: () => hide(ids, !showingHidden),
      disabled: persons.length === 0,
      hint: showingHidden
        ? undefined
        : t(
            'people_page.marked.hide_hint',
            'Only leaves them out of your people page: photos and faces stay'
          ),
    },
    {
      key: 'collection',
      label: t(
        'people_page.marked.add_to_collection',
        'Add to group of people …'
      ),
      run: () => setCollectionOpen(true),
      disabled: persons.length === 0 || owner === undefined,
      hint: owner === undefined && persons.length > 0 ? mixedOwners : undefined,
    },
  ]

  const modals = (
    <>
      {crossPair && (
        <CrossScopeMergeModal
          open={crossOpen}
          own={crossPair.own}
          group={crossPair.group}
          onClose={() => setCrossOpen(false)}
          onLinked={() => {
            setCrossOpen(false)
            onDone()
            setNotice({
              text: t(
                'people_page.link.done',
                'For you, {{name}} now shows the photos of both',
                { name: crossPair.group.label ?? '' }
              ),
            })
          }}
        />
      )}
      <MergeSelectedModal
        open={mergeOpen}
        persons={persons}
        onClose={() => setMergeOpen(false)}
        onMerged={(name, count) => {
          setMergeOpen(false)
          onDone()
          setNotice({
            text: t(
              'people_page.marked.merged_done',
              '{{count}} people merged into {{name}}',
              { count, name }
            ),
          })
        }}
      />
      <AddToPersonCollectionModal
        open={collectionOpen}
        onClose={() => setCollectionOpen(false)}
        personIDs={ids}
        ownerGroupName={owner ?? null}
        onAdded={name => {
          onDone()
          setNotice({
            text: t(
              'people_page.marked.added_done',
              '{{count}} people added to {{name}}',
              { count: ids.length, name }
            ),
          })
        }}
      />
    </>
  )

  const message =
    notice || error ? (
      <div
        data-testid="people-notice"
        role="status"
        className={`mb-4 px-3 py-2 rounded flex items-center gap-3 text-sm ${
          error
            ? 'bg-red-50 text-red-900 dark:bg-red-900 dark:text-red-100'
            : 'bg-blue-50 text-blue-900 dark:bg-blue-900 dark:text-blue-100'
        }`}
      >
        <span className="flex-1">{error ?? notice?.text}</span>
        {!error && notice?.undo && (
          <button
            type="button"
            className="underline font-semibold"
            onClick={notice.undo}
          >
            {t('people_page.marked.undo', 'Undo')}
          </button>
        )}
        <button
          type="button"
          aria-label={t('general.action.close', 'Close')}
          onClick={() => {
            setNotice(null)
            setError(null)
          }}
        >
          ✕
        </button>
      </div>
    ) : null

  return { actions, modals, message }
}

type CrossScopeMergeModalProps = {
  open: boolean
  own: Person
  group: Person
  onClose(): void
  onLinked(): void
}

/**
 * Merging a person of the user's own photos with one of a group's: their
 * photos are either shared with the group, chosen one by one on a page of
 * their own, or the persons are shown as one for the user only.
 */
export const CrossScopeMergeModal = ({
  open,
  own,
  group,
  onClose,
  onLinked,
}: CrossScopeMergeModalProps) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [choice, setChoice] = useState<'publish' | 'link'>('publish')
  const [error, setError] = useState<string | null>(null)
  const [link, { loading }] = useMutation<
    linkFaceGroups,
    linkFaceGroupsVariables
  >(LINK_FACE_GROUPS_MUTATION)

  useEffect(() => {
    if (!open) return
    setChoice('publish')
    setError(null)
  }, [open])

  const unnamed = t('people_page.face_group.unlabeled', 'Unlabeled')
  const ownName = own.label ?? unnamed
  const groupName = group.ownerGroupName ?? ''

  const run = async () => {
    if (choice === 'publish') {
      onClose()
      navigate(`/people/${own.id}/publish/${group.id}`)
      return
    }
    if (loading) return
    setError(null)
    try {
      await link({
        variables: { primary: group.id, ids: [own.id] },
        update: cache => removeFromLists(cache, [own.id]),
        refetchQueries: ['myFaces'],
      })
      onLinked()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const option = (
    value: 'publish' | 'link',
    title: string,
    description: string
  ) => (
    <label className="flex gap-3 py-2 cursor-pointer" key={value}>
      <input
        type="radio"
        name="cross-merge"
        className="mt-1"
        data-testid={`cross-merge-${value}`}
        checked={choice === value}
        onChange={() => setChoice(value)}
      />
      <span>
        <span className="font-semibold block">{title}</span>
        <span className="text-sm text-gray-600 dark:text-gray-400">
          {description}
        </span>
      </span>
    </label>
  )

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t(
        'people_page.cross_merge.title',
        'Merge {{own}} (your own photos) and {{other}} ({{group}})',
        { own: ownName, other: group.label ?? unnamed, group: groupName }
      )}
      description={
        <span className="block max-w-[520px]">
          {t(
            'people_page.cross_merge.description',
            'Persons of your own photos stay private: other members of {{group}} do not see them. Choose how to bring them together.',
            { group: groupName }
          )}
        </span>
      }
      actions={[
        {
          key: 'cancel',
          label: t('general.action.cancel', 'Cancel'),
          onClick: onClose,
        },
        {
          key: 'ok',
          label:
            choice === 'publish'
              ? t('people_page.cross_merge.choose_photos', 'Choose photos …')
              : t('people_page.cross_merge.link', 'Link for me'),
          variant: 'positive',
          onClick: run,
        },
      ]}
    >
      <div className="w-[min(520px,calc(100vw-48px))]">
        {option(
          'publish',
          t(
            'people_page.cross_merge.publish_title',
            'Share photos with {{group}}',
            {
              group: groupName,
            }
          ),
          t(
            'people_page.cross_merge.publish_description',
            'Opens a page with your photos that show {{name}}, all marked. The marked ones move to the Public folder of {{group}} and all its members see them. They stay yours: only you can take them back.',
            { name: ownName, group: groupName }
          )
        )}
        {option(
          'link',
          t('people_page.cross_merge.link_title', 'Link for me only'),
          t(
            'people_page.cross_merge.link_description',
            'You see one person with the photos of both. No file moves, nobody else sees a change.'
          )
        )}
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </div>
    </Modal>
  )
}

type MergeSelectedModalProps = {
  open: boolean
  persons: Person[]
  onClose(): void
  onMerged(name: string, count: number): void
}

/** Asks which of the marked persons the others are merged into */
const MergeSelectedModal = ({
  open,
  persons,
  onClose,
  onMerged,
}: MergeSelectedModalProps) => {
  const { t } = useTranslation()
  const [target, setTarget] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [merge, { loading }] = useMutation<
    mergeSelectedPeople,
    mergeSelectedPeopleVariables
  >(MERGE_SELECTED_PEOPLE_MUTATION)

  useEffect(() => {
    if (!open) return
    setTarget(mergeTarget(persons)?.id ?? null)
    setError(null)
  }, [open])

  const dest = persons.find(p => p.id === target)
  const otherNames = [
    ...new Set(
      persons
        .filter(p => p.id !== target && p.label && p.label !== dest?.label)
        .map(p => p.label)
    ),
  ]
  const unnamed = t('people_page.face_group.unlabeled', 'Unlabeled')

  const run = async () => {
    if (!dest) return
    const sources = persons.filter(p => p.id !== dest.id).map(p => p.id)
    setError(null)
    try {
      await merge({
        variables: { destID: dest.id, srcIDs: sources },
        update: cache => removeFromLists(cache, sources),
      })
      onMerged(dest.label ?? unnamed, persons.length)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('people_page.marked.merge_title', 'Merge people')}
      description={t(
        'people_page.marked.merge_description',
        'All faces become those of the person chosen here.'
      )}
      actions={[
        {
          key: 'cancel',
          label: t('general.action.cancel', 'Cancel'),
          onClick: onClose,
        },
        {
          key: 'merge',
          label: t('people_page.marked.merge', 'Merge'),
          variant: 'positive',
          onClick: run,
        },
      ]}
    >
      <ul
        className="max-h-[50vh] overflow-y-auto w-[min(440px,calc(100vw-48px))]"
        data-testid="merge-selected-choices"
      >
        {persons.map(p => (
          <li key={p.id}>
            <label className="flex items-center gap-3 py-1 cursor-pointer">
              <input
                type="radio"
                name="merge-target"
                checked={p.id === target}
                disabled={loading}
                onChange={() => setTarget(p.id)}
              />
              <FaceCircleImage
                imageFace={p.coverFace}
                selectable={false}
                size="40px"
              />
              <span className={p.label ? '' : 'text-gray-500'}>
                {p.label ?? unnamed}
              </span>
              <span className="text-sm text-gray-500">{p.imageFaceCount}</span>
              {p.ownerGroupName && <OwnerGroupBadge name={p.ownerGroupName} />}
            </label>
          </li>
        ))}
      </ul>
      {otherNames.length > 0 && (
        <p className="mt-3 text-sm text-orange-700 dark:text-orange-300">
          {t(
            'people_page.marked.merge_names_lost',
            'The names {{names}} are given up: afterwards all are {{name}}',
            { names: otherNames.join(', '), name: dest?.label ?? unnamed }
          )}
        </p>
      )}
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </Modal>
  )
}

type SelectionBarProps = {
  count: number
  actions: PeopleAction[]
  onSelectAll(): void
  onClear(): void
}

/** Shows what is marked, and what can be done with it */
export const PeopleSelectionBar = ({
  count,
  actions,
  onSelectAll,
  onClear,
}: SelectionBarProps) => {
  const { t } = useTranslation()
  if (count === 0) return null
  return (
    <div
      data-testid="people-selection-bar"
      className="sticky top-0 z-10 mb-4 px-3 py-2 rounded border flex flex-wrap items-center gap-2 bg-white dark:bg-dark-bg dark:border-dark-border shadow-sm"
    >
      <span className="font-semibold mr-2">
        {t('people_page.marked.count', '{{count}} people marked', {
          count,
        })}
      </span>
      {actions.map(a => (
        <Button
          key={a.key}
          data-testid={`people-action-${a.key}`}
          disabled={a.disabled}
          title={a.hint}
          onClick={a.run}
        >
          {a.label}
        </Button>
      ))}
      <span className="flex-1" />
      <Button onClick={onSelectAll}>
        {t('people_page.marked.select_all', 'Mark all shown')}
      </Button>
      <Button onClick={onClear}>
        {t('people_page.marked.clear', 'Unmark')}
      </Button>
    </div>
  )
}

type PeopleContextMenuProps = {
  x: number
  y: number
  count: number
  actions: PeopleAction[]
  onOpen?: () => void
  onClose(): void
}

/** The menu of a right-click on a person */
export const PeopleContextMenu = ({
  x,
  y,
  count,
  actions,
  onOpen,
  onClose,
}: PeopleContextMenuProps) => {
  const { t } = useTranslation()
  const menuEl = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: x, top: y })

  // keep the menu inside the window
  useLayoutEffect(() => {
    const elem = menuEl.current
    if (!elem) return
    const { width, height } = elem.getBoundingClientRect()
    setPosition({
      left: Math.max(4, Math.min(x, window.innerWidth - width - 4)),
      top: Math.max(4, Math.min(y, window.innerHeight - height - 4)),
    })
  }, [x, y])

  useEffect(() => {
    menuEl.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const close = (event: Event) => {
      if (
        event.target instanceof Node &&
        menuEl.current?.contains(event.target)
      )
        return
      onClose()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('mousedown', close, true)
    document.addEventListener('keydown', key, true)
    window.addEventListener('scroll', onClose, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('mousedown', close, true)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('scroll', onClose, true)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])

  const item = (
    key: string,
    label: string,
    run: () => void,
    options: { disabled?: boolean; hint?: string } = {}
  ) => (
    <button
      key={key}
      type="button"
      role="menuitem"
      data-testid={`people-menu-${key}`}
      disabled={options.disabled}
      title={options.hint}
      className="block w-full text-left px-4 py-2 hover:bg-gray-100 focus:bg-gray-100 focus:outline-none disabled:opacity-50 disabled:hover:bg-transparent dark:hover:bg-dark-bg2 dark:focus:bg-dark-bg2"
      onClick={() => {
        onClose()
        run()
      }}
    >
      {label}
      {options.hint && (
        <span className="block text-xs text-gray-500">{options.hint}</span>
      )}
    </button>
  )

  return createPortal(
    <div
      ref={menuEl}
      role="menu"
      aria-label={t('people_page.marked.menu', 'People')}
      data-testid="people-context-menu"
      className="fixed z-50 min-w-[220px] max-w-[300px] py-1 rounded-md border bg-white shadow-lg text-sm dark:bg-dark-bg dark:border-dark-border dark:text-dark-text"
      style={position}
      onContextMenu={e => {
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      {count > 1 && (
        <div className="px-4 pt-1 pb-1 text-xs uppercase font-semibold text-gray-500">
          {t('people_page.marked.count', '{{count}} people marked', {
            count,
          })}
        </div>
      )}
      {onOpen &&
        item(
          'open',
          t('people_page.marked.open_new_tab', 'Open in new tab'),
          onOpen
        )}
      {actions.map(a =>
        item(a.key, a.label, a.run, { disabled: a.disabled, hint: a.hint })
      )}
    </div>,
    document.body
  )
}
