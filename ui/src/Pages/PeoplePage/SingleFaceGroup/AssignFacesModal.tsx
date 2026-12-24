import React, { useState } from 'react'
import { gql, useMutation, useQuery } from '@apollo/client'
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
  currentFaceGroupID: string
  /** the group the current person belongs to: only its persons are offered */
  currentOwnerGroupName?: string | null
  onAssigned(result: assignImageFaces_assignImageFaces): void
}

/** Choose the right person for wrongly recognized faces, or name a new one. */
const AssignFacesModal = ({
  open,
  onClose,
  imageFaceIDs,
  currentFaceGroupID,
  currentOwnerGroupName = null,
  onAssigned,
}: AssignFacesModalProps) => {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')

  const { data } = useQuery<myFaces, myFacesVariables>(MY_FACES_QUERY, {
    skip: !open,
  })

  const [assign, { loading }] = useMutation<
    assignImageFaces,
    assignImageFacesVariables
  >(ASSIGN_IMAGE_FACES_MUTATION, {
    refetchQueries: ['myFaces', 'pinnedFaces'],
    awaitRefetchQueries: true,
  })

  const name = search.trim()
  const people = (data?.myFaceGroups ?? []).filter(
    group =>
      group.label &&
      group.id !== currentFaceGroupID &&
      faceOwner(group) === currentOwnerGroupName &&
      group.label.toLowerCase().includes(name.toLowerCase())
  )
  const exactMatch = people.some(
    group => group.label?.toLowerCase() === name.toLowerCase()
  )

  const run = (variables: Omit<assignImageFacesVariables, 'imageFaceIDs'>) => {
    if (loading) return
    assign({ variables: { imageFaceIDs, ...variables } })
      .then(result => {
        setSearch('')
        if (result.data) onAssigned(result.data.assignImageFaces)
      })
      .catch(() => {
        // the error link shows the error
      })
  }

  const rowClasses =
    'flex items-center w-full gap-3 px-2 py-2 rounded text-left hover:bg-gray-100 dark:hover:bg-dark-bg2'

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('people_page.assign_faces.title', 'Assign to another person')}
      description={t(
        'people_page.assign_faces.description',
        'Choose who the {{selected}} selected faces show, or type a new name.',
        { selected: imageFaceIDs.length }
      )}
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
        {name !== '' && !exactMatch && (
          <li>
            <button
              type="button"
              className={rowClasses}
              disabled={loading}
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
              disabled={loading}
              onClick={() => run({ faceGroupID: group.id })}
            >
              <span className="shrink-0">
                {group.imageFaces[0] && (
                  <FaceCircleImage
                    imageFace={group.imageFaces[0]}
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
