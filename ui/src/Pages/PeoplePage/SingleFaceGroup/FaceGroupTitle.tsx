import { gql, useMutation } from '@apollo/client'
import React, {
  useState,
  useEffect,
  createRef,
  KeyboardEventHandler,
} from 'react'
import { useTranslation } from 'react-i18next'
import { isNil } from '../../../helpers/utils'
import { Button, TextField } from '../../../primitives/form/Input'
import { MY_FACES_QUERY, SET_GROUP_LABEL_MUTATION } from '../PeoplePage'
import {
  setGroupLabel,
  setGroupLabelVariables,
} from '../__generated__/setGroupLabel'
import DetachImageFacesModal from './DetachImageFacesModal'
import MergeFaceGroupsModal, {
  MergeFaceGroupsModalState,
} from './MergeFaceGroupsModal'
import MoveImageFacesModal from './MoveImageFacesModal'
import { singleFaceGroup_faceGroup } from './__generated__/singleFaceGroup'
import {
  setFaceGroupPinned,
  setFaceGroupPinnedVariables,
} from './__generated__/setFaceGroupPinned'
import { PINNED_FACES_QUERY } from '../../../components/layout/PinnedPeople'
import { UNASSIGN_IMAGE_FACES_MUTATION } from './faceActions'
import {
  unassignImageFaces,
  unassignImageFacesVariables,
} from './__generated__/unassignImageFaces'
import AssignFacesModal from './AssignFacesModal'
import OwnerGroupBadge from '../OwnerGroupBadge'

export const SET_FACE_GROUP_PINNED_MUTATION = gql`
  mutation setFaceGroupPinned($faceGroupID: ID!, $pinned: Boolean!) {
    setFaceGroupPinned(faceGroupID: $faceGroupID, pinned: $pinned) {
      id
      pinned
    }
  }
`

type FaceGroupTitleProps = {
  faceGroup?: singleFaceGroup_faceGroup
  /** faces of this person on the photos the user marked */
  selectedImageFaceIDs?: string[]
  clearSelection?(): void
  /** the marked faces left this person: for another one, or for none (null) */
  onFacesMoved?(faceGroupID: string | null): void
  /** filter and sorting of the photos, shown right of the actions */
  controls?: React.ReactNode
}

const FaceGroupTitle = ({
  faceGroup,
  selectedImageFaceIDs = [],
  clearSelection,
  onFacesMoved,
  controls,
}: FaceGroupTitleProps) => {
  const { t } = useTranslation()

  const [editLabel, setEditLabel] = useState(false)
  const [inputValue, setInputValue] = useState(faceGroup?.label ?? '')
  const inputRef = createRef<HTMLInputElement>()
  const [mergeModalState, setMergeModalState] = useState(
    MergeFaceGroupsModalState.Closed
  )
  const [moveModalOpen, setMoveModalOpen] = useState(false)
  const [detachModalOpen, setDetachModalOpen] = useState(false)

  const [setGroupLabel, { loading: setLabelLoading }] = useMutation<
    setGroupLabel,
    setGroupLabelVariables
  >(SET_GROUP_LABEL_MUTATION)

  const [setPinned, { loading: pinLoading }] = useMutation<
    setFaceGroupPinned,
    setFaceGroupPinnedVariables
  >(SET_FACE_GROUP_PINNED_MUTATION, {
    refetchQueries: [{ query: PINNED_FACES_QUERY }],
  })

  const [assignModalOpen, setAssignModalOpen] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const selectedCount = selectedImageFaceIDs.length

  useEffect(() => {
    if (selectedCount > 0) setStatus(null)
  }, [selectedCount])

  const [unassign, { loading: unassignLoading }] = useMutation<
    unassignImageFaces,
    unassignImageFacesVariables
  >(UNASSIGN_IMAGE_FACES_MUTATION, {
    refetchQueries: ['myFaces', 'pinnedFaces'],
  })

  const personName =
    faceGroup?.label ??
    t('people_page.face_group.unlabeled_person', 'Unlabeled person')

  // Remove this person from the marked photos; other people on them stay
  const detachSelected = () => {
    const count = selectedCount
    unassign({ variables: { imageFaceIDs: selectedImageFaceIDs } })
      .then(() => {
        clearSelection?.()
        onFacesMoved?.(null)
        setStatus(
          t(
            'people_page.selection.detached',
            '{{count_photos}} photos no longer show {{name}}',
            { count_photos: count, name: personName }
          )
        )
      })
      .catch(() => {
        // the error link shows the error
      })
  }

  const resetLabel = () => {
    setInputValue(faceGroup?.label ?? '')
    setEditLabel(false)
  }

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus()
    }
  }, [inputRef])

  useEffect(() => {
    if (!setLabelLoading) {
      resetLabel()
    }
  }, [setLabelLoading])

  const onKeyDown: KeyboardEventHandler<HTMLInputElement> = e => {
    if (e.key == 'Escape') {
      resetLabel()
      return
    }
  }

  let title
  if (!editLabel) {
    title = (
      <>
        <h1
          className={`text-2xl font-semibold ${
            faceGroup?.label ? '' : 'text-gray-600 dark:text-gray-400'
          }`}
        >
          {faceGroup?.label ??
            t('people_page.face_group.unlabeled_person', 'Unlabeled person')}
          {faceGroup?.ownerGroupName && (
            <OwnerGroupBadge name={faceGroup.ownerGroupName} />
          )}
        </h1>
      </>
    )
  } else {
    title = (
      <>
        <TextField
          loading={setLabelLoading}
          ref={inputRef}
          placeholder={t('people_page.face_group.label_placeholder', 'Label')}
          action={() => {
            if (isNil(faceGroup))
              throw new Error('Expected faceGroup to be defined')

            setGroupLabel({
              variables: {
                groupID: faceGroup.id,
                label: inputValue ? inputValue : null,
              },
            })
          }}
          value={inputValue}
          onKeyDown={onKeyDown}
          onChange={e => setInputValue(e.target.value)}
          onBlur={() => {
            resetLabel()
          }}
        />
      </>
    )
  }

  let modals = null
  if (faceGroup) {
    modals = (
      <>
        <MergeFaceGroupsModal
          state={mergeModalState}
          setState={setMergeModalState}
          preselectedDestinationFaceGroup={faceGroup}
          refetchQueries={[
            {
              query: MY_FACES_QUERY,
            },
          ]}
        />
        <MoveImageFacesModal
          open={moveModalOpen}
          setOpen={setMoveModalOpen}
          faceGroup={faceGroup}
        />
        <DetachImageFacesModal
          open={detachModalOpen}
          setOpen={setDetachModalOpen}
          faceGroup={faceGroup}
        />
      </>
    )
  }

  return (
    <>
      {/* stays below the header while scrolling through the photos */}
      <div
        data-testid="face-group-title"
        className="sticky top-[60px] z-[9] -mx-3 px-3 lg:-mx-2 lg:px-2 pt-4 pb-3 mb-3 bg-white dark:bg-dark-bg"
      >
        <div className="mb-2">{title}</div>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <ul className="flex gap-2 flex-wrap">
            <li>
              <Button className="px-3" onClick={() => setEditLabel(true)}>
                {t('people_page.action_label.change_label', 'Change label')}
              </Button>
            </li>
            <li>
              <Button
                className="px-3"
                onClick={() =>
                  setMergeModalState(
                    MergeFaceGroupsModalState.SelectDestination
                  )
                }
              >
                {t('people_page.action_label.merge_face', 'Merge face')}
              </Button>
            </li>
            <li>
              {selectedCount > 0 ? (
                <Button
                  className="px-3"
                  variant="negative"
                  disabled={unassignLoading}
                  onClick={detachSelected}
                >
                  {t('people_page.action_label.detach_images', 'Detach images')}{' '}
                  ({selectedCount})
                </Button>
              ) : (
                <Button
                  className="px-3"
                  title={t(
                    'people_page.selection.hint',
                    'Tip: mark photos with the check in their corner first'
                  )}
                  onClick={() => setDetachModalOpen(true)}
                >
                  {t('people_page.action_label.detach_images', 'Detach images')}
                </Button>
              )}
            </li>
            <li>
              <Button className="px-3" onClick={() => setMoveModalOpen(true)}>
                {t('people_page.action_label.move_faces', 'Move faces')}
              </Button>
            </li>
            {faceGroup && (
              <li>
                <Button
                  className="px-3"
                  disabled={pinLoading}
                  aria-pressed={faceGroup.pinned}
                  onClick={() =>
                    setPinned({
                      variables: {
                        faceGroupID: faceGroup.id,
                        pinned: !faceGroup.pinned,
                      },
                    })
                  }
                >
                  {faceGroup.pinned
                    ? t('people_page.action_label.unpin', 'Remove from menu')
                    : t('people_page.action_label.pin', 'Pin to menu')}
                </Button>
              </li>
            )}
            {selectedCount > 0 && (
              <>
                <li>
                  <Button
                    className="px-3"
                    variant="positive"
                    onClick={() => setAssignModalOpen(true)}
                  >
                    {t(
                      'people_page.selection.assign',
                      'Assign to another person…'
                    )}{' '}
                    ({selectedCount})
                  </Button>
                </li>
                <li>
                  <Button className="px-3" onClick={() => clearSelection?.()}>
                    {t('people_page.selection.clear', 'Clear selection')}
                  </Button>
                </li>
              </>
            )}
          </ul>
          {controls && (
            <div
              data-testid="face-group-controls"
              className="flex gap-2 items-center flex-wrap"
            >
              {controls}
            </div>
          )}
        </div>
        {status && (
          <p role="status" className="mt-2 text-green-700 dark:text-green-400">
            {status}
          </p>
        )}
      </div>
      {modals}
      {faceGroup && (
        <AssignFacesModal
          open={assignModalOpen}
          onClose={() => setAssignModalOpen(false)}
          imageFaceIDs={selectedImageFaceIDs}
          currentFaceGroupID={faceGroup.id}
          currentOwnerGroupName={faceGroup.ownerGroupName}
          onAssigned={result => {
            setAssignModalOpen(false)
            clearSelection?.()
            onFacesMoved?.(result.faceGroup.id)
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
                    { moved: result.moved, name }
                  )
            )
          }}
        />
      )}
    </>
  )
}

export default FaceGroupTitle
