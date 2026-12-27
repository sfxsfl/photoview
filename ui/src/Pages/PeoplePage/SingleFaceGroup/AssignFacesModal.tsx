import React, { useState } from 'react'
import { gql, useApolloClient, useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import Modal from '../../../primitives/Modal'
import { TextField } from '../../../primitives/form/Input'
import FaceCircleImage from '../FaceCircleImage'
import { MY_FACES_QUERY } from '../PeoplePage'
import { faceOwner } from '../faceOwner'
import { myFaces, myFacesVariables } from '../__generated__/myFaces'
import {
  assignImageFaces,
  assignImageFacesVariables,
  assignImageFaces_assignImageFaces,
} from './__generated__/assignImageFaces'
import { ADD_PERSON_TO_MEDIA_MUTATION } from './faceActions'
import {
  addPersonToMedia,
  addPersonToMediaVariables,
} from './__generated__/addPersonToMedia'

export const ASSIGN_IMAGE_FACES_MUTATION = gql`
  mutation assignImageFaces(
    $imageFaceIDs: [ID!]!
    $faceGroupID: ID
    $label: String
  ) {
    assignImageFaces(
      imageFaceIDs: $imageFaceIDs
      faceGroupID: $faceGroupID
      label: $label
    ) {
      faceGroup {
        id
        label
      }
      moved
      skipped
    }
  }
`

type AssignFacesModalProps = {
  open: boolean
  onClose(): void
  imageFaceIDs: string[]
  /** the person the faces have now: not offered */
  currentFaceGroupID?: string | null
  /** the group the current person belongs to: only its persons are offered */
  currentOwnerGroupName?: string | null
  /** add a person to this photo by the name, instead of moving faces */
  addToMediaID?: string
  /** the persons already on the photo: not offered */
  excludeFaceGroupIDs?: string[]
  onAssigned(result: assignImageFaces_assignImageFaces): void
}

/**
 * Choose the right person for wrongly recognized faces, or name a new one;
 * or, with addToMediaID, a person to add to a photo.
 */
const AssignFacesModal = ({
  open,
  onClose,
  imageFaceIDs,
  currentFaceGroupID = null,
  currentOwnerGroupName = null,
  addToMediaID,
  excludeFaceGroupIDs = [],
  onAssigned,
}: AssignFacesModalProps) => {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const adding = addToMediaID !== undefined

  const client = useApolloClient()
  // only persons with a name can be chosen: there may be many thousand
  // without one
  const { data } = useQuery<myFaces, myFacesVariables>(MY_FACES_QUERY, {
    skip: !open,
    variables: { onlyNamed: true },
  })

  const [assign, { loading }] = useMutation<
    assignImageFaces,
    assignImageFacesVariables
  >(ASSIGN_IMAGE_FACES_MUTATION, {
    refetchQueries: ['myFaces', 'pinnedFaces'],
    awaitRefetchQueries: true,
  })

  const [addPerson, { loading: addLoading }] = useMutation<
    addPersonToMedia,
    addPersonToMediaVariables
  >(ADD_PERSON_TO_MEDIA_MUTATION, {
    refetchQueries: ['myFaces', 'pinnedFaces', 'sidebarMediaQuery'],
    awaitRefetchQueries: true,
  })
  const busy = loading || addLoading

  const name = search.trim()
  const people = (data?.myFaceGroups ?? []).filter(
    group =>
      group.label &&
      group.id !== currentFaceGroupID &&
      !excludeFaceGroupIDs.includes(group.id) &&
      faceOwner(group) === currentOwnerGroupName &&
      group.label.toLowerCase().includes(name.toLowerCase())
  )
  const exactMatch = people.some(
    group => group.label?.toLowerCase() === name.toLowerCase()
  )
  // the name of a person who already has these faces or is on the photo
  const alreadyThere = (data?.myFaceGroups ?? []).some(
    group =>
      (group.id === currentFaceGroupID ||
        excludeFaceGroupIDs.includes(group.id)) &&
      faceOwner(group) === currentOwnerGroupName &&
      group.label?.toLowerCase() === name.toLowerCase()
  )

  const run = (variables: Omit<assignImageFacesVariables, 'imageFaceIDs'>) => {
    if (busy) return
    if (adding) {
      addPerson({ variables: { mediaID: addToMediaID, ...variables } })
        .then(result => {
          setSearch('')
          if (result.data)
            onAssigned({
              __typename: 'AssignImageFacesResult',
              faceGroup: result.data.addPersonToMedia,
              moved: 1,
              skipped: 0,
            })
        })
        .catch(() => {
          // the error link shows the error
        })
      return
    }
    assign({ variables: { imageFaceIDs, ...variables } })
      .then(result => {
        setSearch('')
        if (result.data) onAssigned(result.data.assignImageFaces)
      })
      .catch((error: Error) => {
        // the error link shows the error; faces found again meanwhile have
        // new places: load the photo and the person again to retry
        if (error.message.includes('analyzed again')) {
          client.refetchQueries({
            include: ['sidebarMediaQuery', 'singleFaceGroup'],
          })
        }
      })
  }

  const rowClasses =
    'flex items-center w-full gap-3 px-2 py-2 rounded text-left hover:bg-gray-100 dark:hover:bg-dark-bg2'

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        adding
          ? t('people_page.add_person.title', 'Add a person')
          : t('people_page.assign_faces.title', 'Assign to another person')
      }
      description={
        adding
          ? t(
              'people_page.add_person.description',
              'Who else is on this photo? Choose a person or type a new name.'
            )
          : t(
              'people_page.assign_faces.description',
              'Choose who the {{selected}} selected faces show, or type a new name.',
              { selected: imageFaceIDs.length }
            )
      }
      actions={[
        {
          key: 'cancel',
          label: t('general.action.cancel', 'Cancel'),
          onClick: onClose,
        },
      ]}
    >
      <TextField
        fullWidth
        autoFocus
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder={t('people_page.assign_faces.search', 'Name of the person')}
      />
      <ul className="mt-2 max-h-[400px] overflow-auto">
        {name !== '' && alreadyThere && (
          <li className="px-2 py-2 text-gray-600 dark:text-gray-400">
            {adding
              ? t(
                  'people_page.add_person.already_there',
                  '{{name}} is already on this photo',
                  { name }
                )
              : t(
                  'people_page.assign_faces.already_there',
                  'These faces are already {{name}}',
                  { name }
                )}
          </li>
        )}
        {name !== '' && !exactMatch && !alreadyThere && (
          <li>
            <button
              type="button"
              className={rowClasses}
              disabled={busy}
              onClick={() => run({ label: name })}
            >
              <span className="w-[40px] h-[40px] shrink-0 rounded-full bg-green-500 text-white text-2xl leading-[40px] text-center">
                +
              </span>
              <span>
                {t(
                  'people_page.assign_faces.new_person',
                  'New person "{{name}}"',
                  {
                    name,
                  }
                )}
              </span>
            </button>
          </li>
        )}
        {people.map(group => (
          <li key={group.id}>
            <button
              type="button"
              className={rowClasses}
              disabled={busy}
              onClick={() => run({ faceGroupID: group.id })}
            >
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
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  )
}

export default AssignFacesModal
