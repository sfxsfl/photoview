import React, { useState } from 'react'
import { gql, useMutation } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import classNames from 'classnames'
import { Button } from '../../../primitives/form/Input'
import FaceCircleImage from '../FaceCircleImage'
import AssignFacesModal from './AssignFacesModal'
import { singleFaceGroup_faceGroup_imageFaces } from './__generated__/singleFaceGroup'
import {
  unassignImageFaces,
  unassignImageFacesVariables,
} from './__generated__/unassignImageFaces'

export const UNASSIGN_IMAGE_FACES_MUTATION = gql`
  mutation unassignImageFaces($imageFaceIDs: [ID!]!) {
    unassignImageFaces(imageFaceIDs: $imageFaceIDs)
  }
`

type FaceSelectionGridProps = {
  faceGroupID: string
  personName: string
  imageFaces: singleFaceGroup_faceGroup_imageFaces[]
  onDone(): void
  /** The faces were moved to this person, or removed from any (null): reload the list. */
  onMoved?(faceGroupID: string | null): void
}

/** Pick faces of a person, e.g. wrongly recognized ones, and remove them from the person. */
const FaceSelectionGrid = ({
  faceGroupID,
  personName,
  imageFaces,
  onDone,
  onMoved,
}: FaceSelectionGridProps) => {
  const { t } = useTranslation()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [assignOpen, setAssignOpen] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  const [unassign, { loading }] = useMutation<
    unassignImageFaces,
    unassignImageFacesVariables
  >(UNASSIGN_IMAGE_FACES_MUTATION, {
    refetchQueries: ['myFaces', 'pinnedFaces'],
    awaitRefetchQueries: true,
  })

  const toggle = (id: string) => {
    setStatus(null)
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelected(next)
  }

  const allSelected =
    imageFaces.length > 0 && selected.size === imageFaces.length

  const unassignSelected = () => {
    if (
      !window.confirm(
        t(
          'people_page.select_faces.confirm',
          'Remove {{selected}} photos from {{name}}? Each face becomes an unlabeled person; the photos themselves stay.',
          { selected: selected.size, name: personName }
        )
      )
    )
      return

    unassign({ variables: { imageFaceIDs: [...selected] } })
      .then(() => {
        onMoved?.(null)
        setSelected(new Set())
        onDone()
      })
      .catch(() => {
        // the error link shows the error
      })
  }

  return (
    <div>
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 py-2 mb-4 bg-white dark:bg-dark-bg">
        <span className="mr-2">
          {t('people_page.select_faces.selected', '{{selected}} selected', {
            selected: selected.size,
          })}
        </span>
        <Button
          onClick={() =>
            setSelected(
              allSelected ? new Set() : new Set(imageFaces.map(f => f.id))
            )
          }
        >
          {allSelected
            ? t('people_page.select_faces.select_none', 'Select none')
            : t('people_page.select_faces.select_all', 'Select all')}
        </Button>
        <Button
          variant="negative"
          disabled={selected.size === 0 || loading}
          onClick={unassignSelected}
        >
          {t(
            'people_page.select_faces.unassign',
            'Not {{name}} ({{selected}})',
            {
              name: personName,
              selected: selected.size,
            }
          )}
        </Button>
        <Button
          variant="positive"
          disabled={selected.size === 0 || loading}
          onClick={() => setAssignOpen(true)}
        >
          {t('people_page.select_faces.assign', 'Assign to another person…')}
        </Button>
        <Button onClick={onDone}>{t('general.action.cancel', 'Cancel')}</Button>
      </div>
      {status && (
        <p role="status" className="mb-4 text-green-700 dark:text-green-400">
          {status}
        </p>
      )}
      <AssignFacesModal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        imageFaceIDs={[...selected]}
        currentFaceGroupID={faceGroupID}
        onAssigned={result => {
          onMoved?.(result.faceGroup.id)
          setAssignOpen(false)
          setSelected(new Set())
          const name =
            result.faceGroup.label ??
            t('people_page.face_group.unlabeled', 'Unlabeled')
          setStatus(
            result.skipped > 0
              ? t(
                  'people_page.assign_faces.done_skipped',
                  '{{moved}} assigned to {{name}}; {{skipped}} skipped, because {{name}} is already marked on that photo',
                  { moved: result.moved, skipped: result.skipped, name }
                )
              : t(
                  'people_page.assign_faces.done',
                  '{{moved}} assigned to {{name}}',
                  {
                    moved: result.moved,
                    name,
                  }
                )
          )
        }}
      />
      <ul className="flex flex-wrap gap-4">
        {imageFaces.map(face => {
          const isSelected = selected.has(face.id)
          return (
            <li key={face.id}>
              <button
                type="button"
                aria-pressed={isSelected}
                aria-label={face.media.title}
                title={face.media.title}
                onClick={() => toggle(face.id)}
                className={classNames(
                  'relative block rounded-full p-1 border-4',
                  isSelected
                    ? 'border-red-500'
                    : 'border-transparent hover:border-gray-300 dark:hover:border-gray-600'
                )}
              >
                <FaceCircleImage
                  imageFace={face}
                  selectable={false}
                  size="120px"
                />
                {isSelected && (
                  <span className="absolute top-1 right-1 w-7 h-7 rounded-full bg-red-500 text-white text-lg leading-7 text-center">
                    ✕
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export default FaceSelectionGrid
