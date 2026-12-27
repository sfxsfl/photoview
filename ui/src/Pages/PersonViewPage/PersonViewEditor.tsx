import React, { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import Modal from '../../primitives/Modal'
import { TextField } from '../../primitives/form/Input'
import { tailwindClassNames } from '../../helpers/utils'
import FaceCircleImage from '../PeoplePage/FaceCircleImage'
import OwnerGroupBadge from '../PeoplePage/OwnerGroupBadge'
import { MY_FACES_QUERY } from '../PeoplePage/PeoplePage'
import { myFaces, myFacesVariables } from '../PeoplePage/__generated__/myFaces'
import {
  PERSON_VIEWS_QUERY,
  SAVE_PERSON_VIEW_MUTATION,
} from './personViewQueries'
import {
  savePersonView,
  savePersonViewVariables,
} from './__generated__/savePersonView'

type Choice = 'include' | 'exclude'

type Person = { id: string; label: string | null }

export type EditedPersonView = {
  id: string
  name: string
  includePersons: Person[]
  excludePersons: Person[]
}

type PersonViewEditorProps = {
  open: boolean
  onClose(): void
  /** the view to change, or none to create one */
  view?: EditedPersonView
  onSaved?(id: string): void
}

/** Choose the people a view's photos show, and those they must not show. */
const PersonViewEditor = ({
  open,
  onClose,
  view,
  onSaved,
}: PersonViewEditorProps) => {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [choices, setChoices] = useState<Map<string, Choice>>(new Map())
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (!open) return
    setName(view?.name ?? '')
    setSearch('')
    setChoices(
      new Map<string, Choice>([
        ...(view?.includePersons ?? []).map(
          p => [p.id, 'include'] as [string, Choice]
        ),
        ...(view?.excludePersons ?? []).map(
          p => [p.id, 'exclude'] as [string, Choice]
        ),
      ])
    )
  }, [open, view])

  const { data } = useQuery<myFaces, myFacesVariables>(MY_FACES_QUERY, {
    variables: { limit: 1000, offset: 0, onlyNamed: true },
    skip: !open,
  })

  const [save, { loading, error, reset }] = useMutation<
    savePersonView,
    savePersonViewVariables
  >(SAVE_PERSON_VIEW_MUTATION, {
    refetchQueries: [{ query: PERSON_VIEWS_QUERY }, 'personView'],
  })

  const unlabeled = t('people_page.face_group.unlabeled', 'Unlabeled')
  const persons = (data?.myFaceGroups ?? []).filter(
    p =>
      search.trim() === '' ||
      (p.label ?? unlabeled).toLowerCase().includes(search.trim().toLowerCase())
  )
  // named people first, as they are the ones a view is made of
  persons.sort((a, b) => {
    if (!a.label !== !b.label) return a.label ? -1 : 1
    return (a.label ?? '').localeCompare(b.label ?? '')
  })

  const labelOf = (id: string) => {
    const person =
      data?.myFaceGroups.find(p => p.id == id) ??
      [...(view?.includePersons ?? []), ...(view?.excludePersons ?? [])].find(
        p => p.id == id
      )
    return person?.label ?? unlabeled
  }
  const chosen = (choice: Choice) =>
    [...choices.entries()].filter(([, c]) => c == choice).map(([id]) => id)
  const included = chosen('include')
  const excluded = chosen('exclude')

  const setChoice = (id: string, choice: Choice) => {
    const next = new Map(choices)
    if (next.get(id) == choice) next.delete(id)
    else next.set(id, choice)
    setChoices(next)
    reset()
  }

  const close = () => {
    reset()
    onClose()
  }

  const submit = async () => {
    const result = await save({
      variables: {
        id: view?.id ?? null,
        name: name.trim(),
        includePersonIds: included,
        excludePersonIds: excluded,
      },
    }).catch(() => null)
    if (result?.data) {
      onSaved?.(result.data.savePersonView.id)
      onClose()
    }
  }

  const canSave = name.trim() !== '' && included.length > 0 && !loading

  const choiceButton = (person: Person, choice: Choice) => {
    const active = choices.get(person.id) == choice
    return (
      <button
        type="button"
        aria-pressed={active}
        data-testid={`person-view-${choice}-${person.id}`}
        onClick={() => setChoice(person.id, choice)}
        className={tailwindClassNames(
          'px-3 py-0.5 rounded border text-sm whitespace-nowrap',
          'border-gray-200 bg-white hover:bg-gray-100 dark:bg-dark-input-bg dark:border-dark-input-border dark:text-dark-input-text',
          {
            'bg-green-600 border-green-700 text-white hover:bg-green-700 dark:bg-green-700 dark:text-white':
              active && choice == 'include',
            'bg-red-600 border-red-700 text-white hover:bg-red-700 dark:bg-red-700 dark:text-white':
              active && choice == 'exclude',
          }
        )}
      >
        {choice == 'include'
          ? t('person_view.editor.with', 'With')
          : t('person_view.editor.without', 'Without')}
      </button>
    )
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={
        view
          ? t('person_view.editor.title_edit', 'Change view')
          : t('person_view.editor.title_new', 'New view')
      }
      description={
        <span className="block max-w-[560px]">
          {t(
            'person_view.editor.description',
            'The view shows the photos with all people marked "With" and none of the people marked "Without". It is listed in the side menu.'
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
          label={t('person_view.editor.name', 'Name')}
          placeholder={t(
            'person_view.editor.name_placeholder',
            'e.g. Alicia without Patrick'
          )}
          value={name}
          onChange={e => {
            setName(e.target.value)
            reset()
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
          data-testid="person-view-persons"
        >
          {persons.map(person => (
            <li
              key={person.id}
              className="flex items-center gap-2 px-2 py-1 border-b last:border-b-0 dark:border-dark-border"
            >
              <div className="w-8 h-8 flex-shrink-0">
                {person.coverFace && (
                  <FaceCircleImage
                    imageFace={person.coverFace}
                    selectable={false}
                    size="32px"
                  />
                )}
              </div>
              <span className="flex-1 min-w-0 truncate">
                {person.label ?? unlabeled}
                {person.ownerGroupName && (
                  <OwnerGroupBadge name={person.ownerGroupName} />
                )}
              </span>
              {choiceButton(person, 'include')}
              {choiceButton(person, 'exclude')}
            </li>
          ))}
        </ul>
        <p className="text-sm mt-3" data-testid="person-view-summary">
          {included.length === 0
            ? t(
                'person_view.editor.choose_with',
                'Mark at least one person with "With".'
              )
            : excluded.length === 0
            ? t('person_view.summary.with', 'Photos with {{with}}', {
                with: included.map(labelOf).join(' + '),
              })
            : t(
                'person_view.summary.with_without',
                'Photos with {{with}}, without {{without}}',
                {
                  with: included.map(labelOf).join(' + '),
                  without: excluded.map(labelOf).join(', '),
                }
              )}
        </p>
        {error && (
          <p className="text-sm mt-2 text-red-600" role="alert">
            {error.message}
          </p>
        )}
      </div>
    </Modal>
  )
}

export default PersonViewEditor
