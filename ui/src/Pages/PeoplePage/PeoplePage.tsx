import OwnerGroupBadge from './OwnerGroupBadge'
import React, {
  createRef,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { gql, useMutation, useQuery } from '@apollo/client'
import Layout from '../../components/layout/Layout'
import styled from 'styled-components'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import SingleFaceGroup from './SingleFaceGroup/SingleFaceGroup'
import PersonViewEditor from '../PersonViewPage/PersonViewEditor'
import PersonCollectionEditor from '../PersonCollectionPage/PersonCollectionEditor'
import PersonCollectionCards from '../PersonCollectionPage/PersonCollectionCards'
import { useNavigate } from 'react-router-dom'
import { Button, TextField } from '../../primitives/form/Input'
import FaceCircleImage from './FaceCircleImage'
import useScrollPagination from '../../hooks/useScrollPagination'
import PaginateLoader from '../../components/PaginateLoader'
import { useTranslation } from 'react-i18next'
import { useMergeSameNamePeople, useSaveFaceGroupLabel } from './sameName'
import Modal from '../../primitives/Modal'
import {
  myFaces,
  myFacesVariables,
  myFaces_myFaceGroups,
} from './__generated__/myFaces'
import { recognizeUnlabeledFaces } from './__generated__/recognizeUnlabeledFaces'
import { isNil, tailwindClassNames } from '../../helpers/utils'
import classNames from 'classnames'
import MergeFaceGroupsModal, {
  MergeFaceGroupsModalState,
} from './SingleFaceGroup/MergeFaceGroupsModal'
import Dropdown from '../../primitives/form/Dropdown'
import Checkbox from '../../primitives/form/Checkbox'
import {
  FaceGroupFilter,
  FaceGroupOrder,
} from '../../__generated__/globalTypes'
import { FACE_GROUP_OWNERS_QUERY } from './peopleQueries'
import { faceGroupOwners } from './__generated__/faceGroupOwners'
import {
  PeopleContextMenu,
  PeopleSelectionBar,
  usePeopleActions,
  usePeopleSelection,
} from './PeopleSelection'

export const MY_FACES_QUERY = gql`
  query myFaces(
    $limit: Int
    $offset: Int
    $onlyNamed: Boolean
    $search: String
    $filter: FaceGroupFilter
    $order: FaceGroupOrder
  ) {
    myFaceGroups(
      paginate: { limit: $limit, offset: $offset }
      onlyNamed: $onlyNamed
      search: $search
      filter: $filter
      order: $order
    ) {
      id
      label
      ownerGroupName
      imageFaceCount
      hidden
      canEdit
      coverFace {
        id
        rectangle {
          minX
          maxX
          minY
          maxY
        }
        media {
          id
          title
          thumbnail {
            url
            width
            height
          }
        }
      }
    }
  }
`

export const SET_GROUP_LABEL_MUTATION = gql`
  mutation setGroupLabel($groupID: ID!, $label: String) {
    setFaceGroupLabel(faceGroupID: $groupID, label: $label) {
      id
      label
    }
  }
`

const RECOGNIZE_UNLABELED_FACES_MUTATION = gql`
  mutation recognizeUnlabeledFaces {
    recognizeUnlabeledFaces {
      id
    }
  }
`

type FaceDetailsWrapperProps = {
  labeled: boolean
  className?: string
} & React.DetailedHTMLProps<
  React.HTMLAttributes<HTMLSpanElement>,
  HTMLSpanElement
>

const FaceDetailsWrapperInner = ({
  labeled,
  children,
  className,
  ...otherProps
}: FaceDetailsWrapperProps) => (
  <span
    {...otherProps}
    className={classNames(
      className,
      `${labeled ? '' : 'text-gray-400 dark:text-gray-500'}`
    )}
  >
    {children}
  </span>
)

const FaceDetailsWrapper = styled(FaceDetailsWrapperInner)`
  &:hover,
  &:focus-visible {
    color: #2683ca;
  }
`

type FaceDetailsProps = {
  group: {
    __typename: 'FaceGroup'
    id: string
    label: string | null
    imageFaceCount: number
    ownerGroupName?: string | null
    // whether the user may rename the person; unknown counts as yes
    canEdit?: boolean
  }
  className?: string
  textFieldClassName?: string
  editLabel: boolean
  setEditLabel: React.Dispatch<React.SetStateAction<boolean>>
}

export const FaceDetails = ({
  group,
  className,
  textFieldClassName,
  editLabel,
  setEditLabel,
}: FaceDetailsProps) => {
  const { t } = useTranslation()
  const [inputValue, setInputValue] = useState(group.label ?? '')
  const inputRef = createRef<HTMLInputElement>()

  // naming the person as another one of the owner offers to put them together
  const {
    saveLabel,
    modal: sameNameModal,
    busy: loading,
  } = useSaveFaceGroupLabel()

  const resetLabel = () => {
    setInputValue(group.label ?? '')
    setEditLabel(false)
  }

  useEffect(() => {
    inputRef.current?.focus()
  }, [inputRef])

  useEffect(() => {
    if (!loading) {
      resetLabel()
    }
  }, [loading])

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key == 'Escape') {
      resetLabel()
      return
    }
  }

  let label
  if (!editLabel) {
    label = (
      <FaceDetailsWrapper
        className={tailwindClassNames(
          className,
          'whitespace-nowrap inline-block overflow-hidden overflow-clip'
        )}
        labeled={!!group.label}
        // only who may rename the person, for everybody, gets the field
        onClick={() => group.canEdit !== false && setEditLabel(true)}
      >
        <FaceImagesCount>{group.imageFaceCount}</FaceImagesCount>
        <button className="">
          {group.label ?? t('people_page.face_group.unlabeled', 'Unlabeled')}
        </button>
        {group.ownerGroupName && (
          <OwnerGroupBadge name={group.ownerGroupName} />
        )}
        {/* <EditIcon name="pencil" /> */}
      </FaceDetailsWrapper>
    )
  } else {
    label = (
      <FaceDetailsWrapper className={className} labeled={!!group.label}>
        <TextField
          className={textFieldClassName}
          loading={loading}
          ref={inputRef}
          // size="mini"
          placeholder={t('people_page.face_group.label_placeholder', 'Label')}
          // icon="arrow right"
          value={inputValue}
          action={() => {
            saveLabel(group.id, inputValue).finally(resetLabel)
          }}
          onKeyDown={onKeyDown}
          onChange={e => setInputValue(e.target.value)}
          onBlur={() => {
            resetLabel()
          }}
        />
      </FaceDetailsWrapper>
    )
  }

  return (
    <>
      {label}
      {sameNameModal}
    </>
  )
}

const FaceImagesCount = styled.span.attrs({
  className:
    'bg-gray-100 text-gray-900 dark:bg-gray-400 dark:text-black text-sm px-1 mr-2 rounded-md',
})``

type FaceGroupProps = {
  group: myFaces_myFaceGroups
  /** absent where persons can't be marked */
  selection?: {
    checked: boolean
    /** some person is marked: a click marks instead of opening */
    active: boolean
    toggle(range: boolean): void
    contextMenu(x: number, y: number): void
  }
}

export const FaceGroup = ({ group, selection }: FaceGroupProps) => {
  const { t } = useTranslation()
  const previewFace = group.coverFace
  const [editLabel, setEditLabel] = useState(false)

  return (
    <div
      className="m-3 relative group"
      data-testid="face-group"
      data-checked={selection?.checked ? 'true' : undefined}
      onContextMenu={
        selection &&
        (e => {
          e.preventDefault()
          selection.contextMenu(e.clientX, e.clientY)
        })
      }
    >
      <Link
        to={`/people/${group.id}`}
        className={classNames(
          'block rounded-full',
          selection?.checked && 'ring-4 ring-blue-500 ring-offset-2'
        )}
        onClick={
          selection &&
          (e => {
            if (selection.active || e.ctrlKey || e.metaKey || e.shiftKey) {
              e.preventDefault()
              selection.toggle(e.shiftKey)
            }
          })
        }
      >
        <FaceCircleImage imageFace={previewFace} selectable />
      </Link>
      {selection && (
        <button
          type="button"
          role="checkbox"
          aria-checked={selection.checked}
          aria-label={t('people_page.marked.mark', 'Mark')}
          title={t('people_page.marked.mark', 'Mark')}
          data-testid="face-group-check"
          className={classNames(
            'absolute top-1 left-1 rounded-full',
            selection.checked || selection.active
              ? 'opacity-100'
              : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
          )}
          onClick={e => selection.toggle(e.shiftKey)}
        >
          <svg width="28" height="28" viewBox="0 0 26 26">
            <circle
              cx="13"
              cy="13"
              r="11"
              fill={selection.checked ? '#2185d0' : 'rgba(0,0,0,0.35)'}
              stroke="white"
              strokeWidth="2"
            />
            <path
              d="M8 13.5l3.2 3.2L18 10"
              fill="none"
              stroke="white"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      )}
      <FaceDetails
        className="block cursor-pointer text-center w-full mt-3"
        textFieldClassName="w-[140px]"
        group={group}
        editLabel={editLabel}
        setEditLabel={setEditLabel}
      />
    </div>
  )
}

const FaceGroupsWrapper = styled.div`
  display: flex;
  flex-wrap: wrap;
  margin-top: 24px;
`

/**
 * Renders a page that shows a gallery of all people
 */
export const PeoplePage = () => {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const named = params.get('named') ?? 'all'
  const owner = params.get('owner') ?? 'all'
  const order =
    params.get('order') === 'name' ? FaceGroupOrder.NAME : FaceGroupOrder.COUNT
  const showingHidden = params.get('hidden') === '1'
  // typed into the search field in the header
  const typed = params.get('q') ?? ''
  const [search, setSearch] = useState(typed.trim())
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 250)
    return () => clearTimeout(timer)
  }, [typed])
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value === null) next.delete(key)
    else next.set(key, value)
    setParams(next, { replace: true })
  }

  const filter: FaceGroupFilter = { hidden: showingHidden }
  if (named !== 'all') filter.named = named === 'named'
  if (owner === 'own') filter.own = true
  else if (owner !== 'all') filter.userGroupId = owner

  const { data, error, loading, fetchMore } = useQuery<
    myFaces,
    myFacesVariables
  >(MY_FACES_QUERY, {
    variables: {
      limit: 50,
      offset: 0,
      filter,
      order,
      search: search || undefined,
    },
    // hiding or merging elsewhere changes the list
    fetchPolicy: 'cache-and-network',
  })
  const { data: ownersData } = useQuery<faceGroupOwners>(
    FACE_GROUP_OWNERS_QUERY
  )
  const owners = ownersData?.myFaceGroupOwners ?? []

  const persons = data?.myFaceGroups ?? []
  const personIDs = useMemo(() => persons.map(p => p.id), [persons])
  const selection = usePeopleSelection(personIDs)
  const marked = persons.filter(p => selection.selected.has(p.id))
  const [menu, setMenu] = useState<{
    x: number
    y: number
    id: string
  } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const {
    actions,
    modals: actionModals,
    message,
  } = usePeopleActions({
    persons: marked,
    showingHidden,
    onDone: selection.clear,
  })

  // Escape unmarks, Ctrl+A marks all shown
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
        return
      if (document.querySelector('[role="dialog"]')) return
      if (e.key === 'Escape' && selection.selected.size > 0) {
        selection.clear()
      } else if (e.key === 'a' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        selection.selectAll()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [selection])

  const [mergeModalState, setMergeModalState] = useState(
    MergeFaceGroupsModalState.Closed
  )
  const { merge: mergeSameName, loading: mergingSameName } =
    useMergeSameNamePeople()
  const [sameNameConfirm, setSameNameConfirm] = useState(false)
  const [sameNameResult, setSameNameResult] = useState<number | null>(null)
  const runMergeSameName = async () => {
    setSameNameConfirm(false)
    const { data } = await mergeSameName()
    setSameNameResult(data?.mergeSameNameFaceGroups ?? 0)
  }

  const [viewEditorOpen, setViewEditorOpen] = useState(false)
  const [collectionEditorOpen, setCollectionEditorOpen] = useState(false)
  const navigate = useNavigate()
  const [recognizeUnlabeled, { loading: recognizeUnlabeledLoading }] =
    useMutation<recognizeUnlabeledFaces>(RECOGNIZE_UNLABELED_FACES_MUTATION)

  const { containerElem, finished: finishedLoadingMore } =
    useScrollPagination<myFaces>({
      loading,
      fetchMore,
      data,
      getItems: data => data.myFaceGroups,
    })

  if (error) {
    return <div>{error.message}</div>
  }

  let faces: JSX.Element[] | null = null
  if (data) {
    faces = data.myFaceGroups.map(faceGroup => (
      <FaceGroup
        key={faceGroup.id}
        group={faceGroup}
        selection={{
          checked: selection.selected.has(faceGroup.id),
          active: selection.selected.size > 0,
          toggle: range => selection.toggle(faceGroup.id, range),
          contextMenu: (x, y) => {
            if (!selection.selected.has(faceGroup.id))
              selection.selectOnly(faceGroup.id)
            setMenu({ x, y, id: faceGroup.id })
          },
        }}
      />
    ))
  }

  const filterBar = (
    <div
      className="flex flex-wrap items-center gap-3 mb-4"
      data-testid="people-filter"
    >
      <Dropdown
        aria-label={t('people_page.filter.named_label', 'Which people')}
        data-testid="people-filter-named"
        items={[
          { value: 'all', label: t('people_page.filter.all', 'All people') },
          { value: 'named', label: t('people_page.filter.named', 'With name') },
          {
            value: 'unnamed',
            label: t('people_page.filter.unnamed', 'Without name'),
          },
        ]}
        selected={named}
        setSelected={v => setParam('named', v === 'all' ? null : v)}
      />
      {owners.length > 0 && (
        <Dropdown
          aria-label={t('people_page.filter.owner_label', 'From whose photos')}
          data-testid="people-filter-owner"
          items={[
            {
              value: 'all',
              label: t('people_page.filter.owner_all', 'All photos'),
            },
            {
              value: 'own',
              label: t('people_page.filter.owner_own', 'My own photos'),
            },
            ...owners.map(o => ({ value: o.id, label: o.name })),
          ]}
          selected={owner}
          setSelected={v => setParam('owner', v === 'all' ? null : v)}
        />
      )}
      <Dropdown
        aria-label={t('people_page.filter.order_label', 'Order')}
        data-testid="people-filter-order"
        items={[
          {
            value: 'count',
            label: t('people_page.filter.order_count', 'Most photos first'),
          },
          {
            value: 'name',
            label: t('people_page.filter.order_name', 'By name'),
          },
        ]}
        selected={order === FaceGroupOrder.NAME ? 'name' : 'count'}
        setSelected={v => setParam('order', v === 'name' ? v : null)}
      />
      <Checkbox
        data-testid="people-filter-hidden"
        label={t('people_page.filter.hidden', 'Show only hidden people')}
        checked={showingHidden}
        onChange={e => setParam('hidden', e.target.checked ? '1' : null)}
      />
    </div>
  )

  let modals = null
  modals = (
    <MergeFaceGroupsModal
      state={mergeModalState}
      setState={setMergeModalState}
      refetchQueries={[
        {
          query: MY_FACES_QUERY,
        },
      ]}
    />
  )

  return (
    <Layout title={t('title.people', 'People')}>
      <ul className="flex gap-2 flex-wrap mb-6">
        <li>
          <Button
            aria-label="Recognize unlabled faces"
            disabled={recognizeUnlabeledLoading}
            onClick={() => {
              recognizeUnlabeled()
            }}
          >
            {t(
              'people_page.recognize_unlabeled_faces_button',
              'Recognize unlabeled faces'
            )}
          </Button>
        </li>
        <li>
          <Button
            data-testid="group-unknown-people"
            title={t(
              'people_page.clusters.button_title',
              'Unnamed people that look alike, to name in one go'
            )}
            onClick={() => navigate('/people/clusters')}
          >
            {t('people_page.clusters.button', 'Group unknown people')}
          </Button>
        </li>
        <li>
          <Button
            aria-label="Merge people"
            onClick={() => {
              setMergeModalState(MergeFaceGroupsModalState.SelectDestination)
            }}
          >
            {t('people_page.action_label.merge_people', 'Merge people')}
          </Button>
        </li>
        <li>
          <Button
            data-testid="merge-same-name"
            disabled={mergingSameName}
            title={t(
              'people_page.same_name.cleanup_hint',
              'Puts people of exactly the same name together, separately for your own photos and for each group'
            )}
            onClick={() => setSameNameConfirm(true)}
          >
            {t(
              'people_page.same_name.cleanup',
              'Merge people of the same name'
            )}
          </Button>
        </li>
        <li>
          <Button
            data-testid="new-person-view"
            title={t(
              'person_view.new.title',
              'Photos with some people and without others, e.g. Alicia and Patrick without Oma: listed in the side menu'
            )}
            onClick={() => setViewEditorOpen(true)}
          >
            {t('person_view.new.button', 'New view')}
          </Button>
        </li>
        <li>
          <Button
            data-testid="new-person-collection"
            title={t(
              'person_collection.new.title',
              'Put people and photos together by hand, e.g. a club: all photos of its people and the photos you add'
            )}
            onClick={() => setCollectionEditorOpen(true)}
          >
            {t('person_collection.new.button', 'New group of people')}
          </Button>
        </li>
      </ul>

      <PersonCollectionCards />

      {filterBar}
      {message}
      {sameNameResult !== null && (
        <p
          className="mb-4 text-sm text-gray-700 dark:text-gray-300"
          data-testid="same-name-result"
        >
          {sameNameResult > 0
            ? t(
                'people_page.same_name.cleanup_done',
                '{{count}} people were put together with a person of the same name',
                { count: sameNameResult }
              )
            : t(
                'people_page.same_name.cleanup_none',
                'No people of the same name to put together'
              )}
        </p>
      )}
      <Modal
        open={sameNameConfirm}
        onClose={() => setSameNameConfirm(false)}
        title={t(
          'people_page.same_name.cleanup',
          'Merge people of the same name'
        )}
        description={
          <span className="block max-w-[460px]">
            {t(
              'people_page.same_name.cleanup_confirm',
              'All people with exactly the same name become one person, the one with the most photos. People of your own photos and of a group stay apart, so your private photos stay private.'
            )}
          </span>
        }
        actions={[
          {
            key: 'cancel',
            label: t('general.action.cancel', 'Cancel'),
            onClick: () => setSameNameConfirm(false),
          },
          {
            key: 'merge',
            label: t('people_page.same_name.cleanup_submit', 'Merge'),
            variant: 'positive',
            onClick: runMergeSameName,
          },
        ]}
      />
      <PeopleSelectionBar
        count={marked.length}
        actions={actions}
        onSelectAll={selection.selectAll}
        onClear={selection.clear}
      />
      {data && persons.length === 0 && (
        <p className="text-gray-500 mt-6" data-testid="people-empty">
          {showingHidden
            ? t('people_page.filter.no_hidden', 'No hidden people')
            : t('people_page.filter.none', 'No people match')}
        </p>
      )}
      <FaceGroupsWrapper ref={containerElem}>{faces}</FaceGroupsWrapper>
      {menu && (
        <PeopleContextMenu
          x={menu.x}
          y={menu.y}
          count={marked.length}
          actions={actions}
          // the person right-clicked, always in a new tab
          onOpen={() => window.open(`/people/${menu.id}`, '_blank', 'noopener')}
          onClose={closeMenu}
        />
      )}
      {actionModals}
      <PaginateLoader
        active={!finishedLoadingMore && !loading}
        text={t('general.loading.paginate.faces', 'Loading more people')}
      />
      {modals}
      <PersonCollectionEditor
        open={collectionEditorOpen}
        onClose={() => setCollectionEditorOpen(false)}
        onSaved={id => navigate(`/person-collections/${id}`)}
      />
      <PersonViewEditor
        open={viewEditorOpen}
        onClose={() => setViewEditorOpen(false)}
        onSaved={id => navigate(`/person-views/${id}`)}
      />
    </Layout>
  )
}

/**
 * Renders a page for an individual person
 */
export const PersonPage = () => {
  const { t } = useTranslation()
  const { person } = useParams()
  if (isNil(person))
    throw new Error('Expected `person` parameter to be defined')

  return (
    <Layout title={t('title.people', 'People')}>
      <SingleFaceGroup faceGroupID={person} />
    </Layout>
  )
}
