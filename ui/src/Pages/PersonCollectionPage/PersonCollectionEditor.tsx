import React, { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import Modal from '../../primitives/Modal'
import { TextField } from '../../primitives/form/Input'
import FaceCircleImage from '../PeoplePage/FaceCircleImage'
import OwnerGroupBadge from '../PeoplePage/OwnerGroupBadge'
import { MY_FACES_QUERY } from '../PeoplePage/PeoplePage'
import { myFaces, myFacesVariables } from '../PeoplePage/__generated__/myFaces'
import {
  ADD_TO_PERSON_COLLECTION_MUTATION,
  CREATE_PERSON_COLLECTION_MUTATION,
  PERSON_COLLECTION_REFETCH,
  REMOVE_FROM_PERSON_COLLECTION_MUTATION,
  RENAME_PERSON_COLLECTION_MUTATION,
} from './personCollectionQueries'
import { personCollectionError } from './personCollectionErrors'
import {
  createPersonCollection,
  createPersonCollectionVariables,
} from './__generated__/createPersonCollection'
import {
  renamePersonCollection,
  renamePersonCollectionVariables,
} from './__generated__/renamePersonCollection'
import {
  addToPersonCollection,
  addToPersonCollectionVariables,
} from './__generated__/addToPersonCollection'
import {
  removeFromPersonCollection,
  removeFromPersonCollectionVariables,
} from './__generated__/removeFromPersonCollection'

type Person = { id: string; label: string | null }

export type EditedPersonCollection = {
  id: string
  name: string
  ownerGroupName: string | null
  persons: Person[]
}

type PersonCollectionEditorProps = {
  open: boolean
  onClose(): void
  /** the group to change, or none to create one */
  collection?: EditedPersonCollection
  onSaved?(id: string): void
}

/** Name a group of people and choose its people. */
const PersonCollectionEditor = ({
  open,
  onClose,
  collection,
  onSaved,
}: PersonCollectionEditorProps) => {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(collection?.name ?? '')
    setSearch('')
    setError(null)
    setChosen(new Set((collection?.persons ?? []).map(p => p.id)))
  }, [open, collection])

  const { data } = useQuery<myFaces, myFacesVariables>(MY_FACES_QUERY, {
    variables: { limit: 1000, offset: 0, onlyNamed: true },
    skip: !open,
  })

  const options = { refetchQueries: PERSON_COLLECTION_REFETCH }
  const [create] = useMutation<
    createPersonCollection,
    createPersonCollectionVariables
  >(CREATE_PERSON_COLLECTION_MUTATION, options)
  const [rename] = useMutation<
    renamePersonCollection,
    renamePersonCollectionVariables
  >(RENAME_PERSON_COLLECTION_MUTATION, options)
  const [add] = useMutation<
    addToPersonCollection,
    addToPersonCollectionVariables
  >(ADD_TO_PERSON_COLLECTION_MUTATION, options)
  const [remove] = useMutation<
    removeFromPersonCollection,
    removeFromPersonCollectionVariables
  >(REMOVE_FROM_PERSON_COLLECTION_MUTATION, options)

  const unlabeled = t('people_page.face_group.unlabeled', 'Unlabeled')
  const allPersons = data?.myFaceGroups ?? []

  // a group holds the people of one owner: those of the group being changed,
  // or of the first person chosen
  const firstChosen = allPersons.find(p => chosen.has(p.id))
  const owner: string | null | undefined = collection
    ? collection.ownerGroupName
    : firstChosen
    ? firstChosen.ownerGroupName
    : undefined

  const persons = allPersons
    .filter(p => owner === undefined || p.ownerGroupName === owner)
    .filter(
      p =>
        chosen.has(p.id) ||
        search.trim() === '' ||
        (p.label ?? unlabeled)
          .toLowerCase()
          .includes(search.trim().toLowerCase())
    )
  // the chosen people first, then named ones
  persons.sort((a, b) => {
    if (chosen.has(a.id) !== chosen.has(b.id)) return chosen.has(a.id) ? -1 : 1
    if (!a.label !== !b.label) return a.label ? -1 : 1
    return (a.label ?? '').localeCompare(b.label ?? '')
  })

  const toggle = (id: string) => {
    const next = new Set(chosen)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setChosen(next)
    setError(null)
  }

  const close = () => {
    setError(null)
    onClose()
  }

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      if (!collection) {
        const result = await create({
          variables: {
            name: name.trim(),
            personIds: [...chosen],
            mediaIds: [],
          },
        })
        if (result.data) onSaved?.(result.data.createPersonCollection.id)
      } else {
        const before = new Set(collection.persons.map(p => p.id))
        const added = [...chosen].filter(id => !before.has(id))
        const removed = [...before].filter(id => !chosen.has(id))
        if (name.trim() !== collection.name) {
          await rename({ variables: { id: collection.id, name: name.trim() } })
        }
        if (added.length > 0) {
          await add({
            variables: { id: collection.id, personIds: added, mediaIds: [] },
          })
        }
        if (removed.length > 0) {
          await remove({
            variables: { id: collection.id, personIds: removed, mediaIds: [] },
          })
        }
        onSaved?.(collection.id)
      }
      onClose()
    } catch (e) {
      setError(personCollectionError(t, (e as Error).message))
    } finally {
      setBusy(false)
    }
  }

  const canSave =
    name.trim() !== '' && (chosen.size > 0 || !!collection) && !busy

  return (
    <Modal
      open={open}
      onClose={close}
      title={
        collection
          ? t('person_collection.editor.title_edit', 'Change group of people')
          : t('person_collection.editor.title_new', 'New group of people')
      }
      description={
        <span className="block max-w-[560px]">
          {t(
            'person_collection.editor.description',
            'A group of people shows all photos of its people, also new ones, and the photos you add to it one by one, e.g. group photos of people without a name. Names and faces stay as they are.'
          )}
        </span>
      }
      actions={[
        {
          key: 'cancel',
          label: t('general.action.cancel', 'Cancel'),
          onClick: close,
        },
        {
          key: 'save',
          label: t('general.action.save', 'Save'),
          variant: 'positive',
          onClick: () => {
            if (canSave) submit()
          },
        },
      ]}
    >
      <div className="w-[min(560px,calc(100vw-48px))]">
        <TextField
          label={t('person_collection.editor.name', 'Name')}
          placeholder={t(
            'person_collection.editor.name_placeholder',
            'e.g. KB 85'
          )}
          value={name}
          onChange={e => {
            setName(e.target.value)
            setError(null)
          }}
          fullWidth
          wrapperClassName="mb-3"
        />
        <TextField
          placeholder={t('person_view.editor.search', 'Search people')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          fullWidth
          wrapperClassName="mb-2"
        />
        <ul
          className="max-h-[45vh] overflow-y-auto border rounded dark:border-dark-border"
          data-testid="person-collection-persons"
        >
          {persons.map(person => (
            <li
              key={person.id}
              className="border-b last:border-b-0 dark:border-dark-border"
            >
              <label className="flex items-center gap-2 px-2 py-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={chosen.has(person.id)}
                  onChange={() => toggle(person.id)}
                  aria-label={person.label ?? unlabeled}
                />
                <div className="w-8 h-8 flex-shrink-0">
                  <FaceCircleImage
                    imageFace={person.coverFace}
                    selectable={false}
                    size="32px"
                  />
                </div>
                <span className="flex-1 min-w-0 truncate">
                  {person.label ?? unlabeled}
                  {person.ownerGroupName && (
                    <OwnerGroupBadge name={person.ownerGroupName} />
                  )}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <p className="text-sm mt-3" data-testid="person-collection-summary">
          {t('person_collection.editor.chosen', '{{count}} people chosen', {
            count: chosen.size,
          })}
        </p>
        {error && (
          <p className="text-sm mt-2 text-red-600" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}

export default PersonCollectionEditor
