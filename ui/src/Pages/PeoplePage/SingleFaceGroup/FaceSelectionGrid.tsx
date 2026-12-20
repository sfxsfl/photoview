import React, { useState } from 'react'
import { gql, useMutation } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import classNames from 'classnames'
import { Button } from '../../../primitives/form/Input'
import FaceCircleImage from '../FaceCircleImage'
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
  personName: string
  imageFaces: singleFaceGroup_faceGroup_imageFaces[]
  onDone(): void
}

/** Pick faces of a person, e.g. wrongly recognized ones, and remove them from the person. */
const FaceSelectionGrid = ({
  personName,
  imageFaces,
  onDone,
}: FaceSelectionGridProps) => {
  const { t } = useTranslation()
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const [unassign, { loading }] = useMutation<
    unassignImageFaces,
    unassignImageFacesVariables
  >(UNASSIGN_IMAGE_FACES_MUTATION, {
    refetchQueries: ['singleFaceGroup', 'myFaces', 'pinnedFaces'],
    awaitRefetchQueries: true,
  })

  const toggle = (id: string) => {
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
        <Button onClick={onDone}>{t('general.action.cancel', 'Cancel')}</Button>
      </div>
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
