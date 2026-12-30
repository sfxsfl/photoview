import React, { useState } from 'react'
import { useApolloClient, useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import Modal from '../../../primitives/Modal'
import { TextField } from '../../../primitives/form/Input'
import FaceCircleImage from '../FaceCircleImage'
import { MY_FACES_QUERY } from '../PeoplePage'
import { faceOwner } from '../faceOwner'
import { myFaces, myFacesVariables } from '../__generated__/myFaces'
import { ADD_PERSON_TO_MEDIA_MUTATION } from './faceActions'
import {
  addPersonToMedia,
  addPersonToMediaVariables,
} from './__generated__/addPersonToMedia'

/** A person chosen to be added: a known one, or a new one by the name */
type Choice = { faceGroupID?: string; label: string }

type AddPeopleModalProps = {
  open: boolean
  onClose(): void
  mediaID: string
  /** the group the photo's persons belong to: only its persons are offered */
  ownerGroupName?: string | null
  /** the persons already on the photo: not offered */
  excludeFaceGroupIDs?: string[]
  /** after adding, with how many were added */
  onAdded(added: number): void
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/**
 * Who else is on a photo: choose any number of known persons, or type new
 * names, then add them all at once.
 */
const AddPeopleModal = ({
  open,
  onClose,
  mediaID,
  ownerGroupName = null,
  excludeFaceGroupIDs = [],
  onAdded,
}: AddPeopleModalProps) => {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [chosen, setChosen] = useState<Choice[]>([])
  const [busy, setBusy] = useState(false)

  // only persons with a name can be chosen: there may be many thousand
  // without one
  const { data } = useQuery<myFaces, myFacesVariables>(MY_FACES_QUERY, {
    skip: !open,
    variables: { onlyNamed: true },
  })

  const client = useApolloClient()
  const [addPerson] = useMutation<addPersonToMedia, addPersonToMediaVariables>(
    ADD_PERSON_TO_MEDIA_MUTATION
  )

  const close = () => {
    setSearch('')
    setChosen([])
    onClose()
  }

  const name = search.trim()
  const named = (data?.myFaceGroups ?? []).filter(
    group => group.label && faceOwner(group) === ownerGroupName
  )
  const people = named.filter(
    group =>
      !excludeFaceGroupIDs.includes(group.id) &&
      group.label!.toLowerCase().includes(name.toLowerCase())
  )
  const exactMatch = people.some(group => sameName(group.label!, name))
  // the name of a person who is on the photo already
  const alreadyThere = named.some(
    group =>
      excludeFaceGroupIDs.includes(group.id) && sameName(group.label!, name)
  )
  const newNameChosen = chosen.some(
    choice => !choice.faceGroupID && sameName(choice.label, name)
  )

  const isChosen = (faceGroupID: string) =>
    chosen.some(choice => choice.faceGroupID === faceGroupID)

  const toggle = (choice: Choice) =>
    setChosen(current =>
      choice.faceGroupID && isChosen(choice.faceGroupID)
        ? current.filter(c => c.faceGroupID !== choice.faceGroupID)
        : [...current, choice]
    )

  const add = async () => {
    if (busy || chosen.length === 0) return
    setBusy(true)
    let added = 0
    try {
      // one after the other, so a new name is one new person
      for (const choice of chosen) {
        await addPerson({
          variables: choice.faceGroupID
            ? { mediaID, faceGroupID: choice.faceGroupID }
            : { mediaID, label: choice.label },
        })
        added++
      }
    } catch {
      // the error link shows the error; those added so far stay
    } finally {
      setBusy(false)
    }
    if (added > 0) {
      // the photo's persons and the people page show them; a failing reload
      // leaves them as they were, the persons are added all the same
      client
        .refetchQueries({
          include: ['myFaces', 'pinnedFaces', 'sidebarMediaQuery'],
        })
        .catch(() => undefined)
      setSearch('')
      setChosen([])
      onAdded(added)
    }
  }

  const rowClasses =
    'flex items-center w-full gap-3 px-2 py-2 rounded text-left hover:bg-gray-100 dark:hover:bg-dark-bg2'

  return (
    <Modal
      open={open}
      onClose={close}
      title={t('people_page.add_person.title', 'Add a person')}
      description={t(
        'people_page.add_person.description_multiple',
        'Who else is on this photo? Choose one or more persons or type new names, then add them.'
      )}
      actions={[
        {
          key: 'cancel',
          label: t('general.action.cancel', 'Cancel'),
          onClick: close,
        },
        {
          key: 'add',
          label: t('people_page.add_person.add_chosen', 'Add ({{count}})', {
            count: chosen.length,
          }),
          variant: 'positive',
          disabled: busy || chosen.length === 0,
          onClick: () => {
            add()
          },
        },
      ]}
    >
      {chosen.length > 0 && (
        <ul className="flex flex-wrap gap-2 mb-2" data-testid="chosen-people">
          {chosen.map(choice => (
            <li key={choice.faceGroupID ?? `new:${choice.label}`}>
              <button
                type="button"
                className="px-2 py-0.5 rounded-full bg-green-100 text-green-900 dark:bg-green-900 dark:text-green-100 text-sm"
                aria-label={t(
                  'people_page.add_person.unchoose',
                  'Remove {{name}}',
                  {
                    name: choice.label,
                  }
                )}
                onClick={() =>
                  setChosen(current => current.filter(c => c !== choice))
                }
              >
                {choice.label} ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <TextField
        fullWidth
        autoFocus
        value={search}
        onChange={e => setSearch(e.target.value)}
        onKeyDown={e => {
          // Enter takes a new name, so several can be typed one after another
          if (
            e.key === 'Enter' &&
            name !== '' &&
            !exactMatch &&
            !alreadyThere &&
            !newNameChosen
          ) {
            e.preventDefault()
            toggle({ label: name })
            setSearch('')
          }
        }}
        placeholder={t('people_page.assign_faces.search', 'Name of the person')}
      />
      <ul className="mt-2 max-h-[400px] overflow-auto">
        {name !== '' && alreadyThere && (
          <li className="px-2 py-2 text-gray-600 dark:text-gray-400">
            {t(
              'people_page.add_person.already_there',
              '{{name}} is already on this photo',
              { name }
            )}
          </li>
        )}
        {name !== '' && !exactMatch && !alreadyThere && !newNameChosen && (
          <li>
            <button
              type="button"
              className={rowClasses}
              disabled={busy}
              onClick={() => {
                toggle({ label: name })
                setSearch('')
              }}
            >
              <span className="w-[40px] h-[40px] shrink-0 rounded-full bg-green-500 text-white text-2xl leading-[40px] text-center">
                +
              </span>
              <span>
                {t(
                  'people_page.assign_faces.new_person',
                  'New person "{{name}}"',
                  { name }
                )}
              </span>
            </button>
          </li>
        )}
        {people.map(group => (
          <li key={group.id}>
            <label className={`${rowClasses} cursor-pointer`}>
              <input
                type="checkbox"
                className="shrink-0"
                checked={isChosen(group.id)}
                disabled={busy}
                onChange={() =>
                  toggle({ faceGroupID: group.id, label: group.label! })
                }
              />
              <span className="shrink-0">
                {group.coverFace && (
                  <FaceCircleImage
                    imageFace={group.coverFace}
                    selectable={false}
                    size="40px"
                  />
                )}
              </span>
              <span>{group.label}</span>
            </label>
          </li>
        ))}
      </ul>
    </Modal>
  )
}

export default AddPeopleModal
