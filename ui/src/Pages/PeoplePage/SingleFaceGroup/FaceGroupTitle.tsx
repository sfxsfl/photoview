import { gql, useMutation } from '@apollo/client'
import React, {
  useState,
  useEffect,
  createRef,
  KeyboardEventHandler,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { isNil } from '../../../helpers/utils'
import { Button, TextField } from '../../../primitives/form/Input'
import { MY_FACES_QUERY } from '../PeoplePage'
import { useSaveFaceGroupLabel } from '../sameName'
import SharePersonButtons from './SharePersonButtons'
import MergeFaceGroupsModal, {
  MergeFaceGroupsModalState,
} from './MergeFaceGroupsModal'
import { singleFaceGroup_faceGroup } from './__generated__/singleFaceGroup'
import {
  setFaceGroupPinned,
  setFaceGroupPinnedVariables,
} from './__generated__/setFaceGroupPinned'
import { PINNED_FACES_QUERY } from '../../../components/layout/PinnedPeople'
import {
  CONFIRM_IMAGE_FACES_MUTATION,
  DISMISS_IMAGE_FACES_MUTATION,
  SET_FACE_GROUP_COVER_MUTATION,
  UNASSIGN_IMAGE_FACES_MUTATION,
} from './faceActions'
import {
  setFaceGroupCover,
  setFaceGroupCoverVariables,
} from './__generated__/setFaceGroupCover'
import {
  unassignImageFaces,
  unassignImageFacesVariables,
} from './__generated__/unassignImageFaces'
import {
  dismissImageFaces,
  dismissImageFacesVariables,
} from './__generated__/dismissImageFaces'
import {
  confirmImageFaces,
  confirmImageFacesVariables,
} from './__generated__/confirmImageFaces'
import AssignFacesModal from './AssignFacesModal'
import AddToPersonCollectionModal from '../../PersonCollectionPage/AddToPersonCollectionModal'
import OwnerGroupBadge from '../OwnerGroupBadge'
import { useRegisterPageMediaActions } from '../../../components/photoGallery/mediaSelection/pageMediaActions'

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
  /** the faces of this person on these photos */
  faceIDsOf?(mediaIDs: string[]): string[]
  clearSelection?(): void
  /** the marked faces left this person: for another one, or for none (null) */
  onFacesMoved?(faceGroupID: string | null): void
  /** filter and sorting of the photos, shown right of the actions */
  controls?: React.ReactNode
}

const FaceGroupTitle = ({
  faceGroup,
  faceIDsOf = () => [],
  clearSelection,
  onFacesMoved,
  controls,
}: FaceGroupTitleProps) => {
  const { t } = useTranslation()
  const navigate = useNavigate()

  const [editLabel, setEditLabel] = useState(false)
  const [inputValue, setInputValue] = useState(faceGroup?.label ?? '')
  const inputRef = createRef<HTMLInputElement>()
  const [mergeModalState, setMergeModalState] = useState(
    MergeFaceGroupsModalState.Closed
  )

  // naming the person as another one of the owner offers to put them together
  const {
    saveLabel,
    modal: sameNameModal,
    busy: setLabelLoading,
  } = useSaveFaceGroupLabel(id => navigate(`/people/${id}`))

  const [setPinned, { loading: pinLoading }] = useMutation<
    setFaceGroupPinned,
    setFaceGroupPinnedVariables
  >(SET_FACE_GROUP_PINNED_MUTATION, {
    refetchQueries: [{ query: PINNED_FACES_QUERY }],
  })

  // the faces to give another person, and whether they are of the marked photos
  const [assigning, setAssigning] = useState<{
    faceIDs: string[]
    fromSelection: boolean
  } | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [collectionOpen, setCollectionOpen] = useState(false)

  const [unassign, { loading: unassignLoading }] = useMutation<
    unassignImageFaces,
    unassignImageFacesVariables
  >(UNASSIGN_IMAGE_FACES_MUTATION, {
    refetchQueries: ['myFaces', 'pinnedFaces'],
  })

  const [dismiss, { loading: dismissLoading }] = useMutation<
    dismissImageFaces,
    dismissImageFacesVariables
  >(DISMISS_IMAGE_FACES_MUTATION, {
    refetchQueries: ['myFaces', 'pinnedFaces'],
  })

  // Not a face at all, e.g. a glass: found there never again
  const dismissFaces = (imageFaceIDs: string[], fromSelection: boolean) => {
    const count = imageFaceIDs.length
    if (count === 0 || dismissLoading) return
    setStatus(null)
    dismiss({ variables: { imageFaceIDs } })
      .then(() => {
        if (fromSelection) clearSelection?.()
        onFacesMoved?.(null)
        setStatus(
          t(
            'people_page.selection.dismissed',
            '{{count_photos}} faces removed',
            { count_photos: count }
          )
        )
      })
      .catch(() => {
        // the error link shows the error
      })
  }

  const [setCover, { loading: coverLoading }] = useMutation<
    setFaceGroupCover,
    setFaceGroupCoverVariables
  >(SET_FACE_GROUP_COVER_MUTATION, {
    refetchQueries: ['myFaces', 'pinnedFaces'],
  })

  // Show the person by the face on this photo, e.g. on the people page
  const chooseCover = (mediaIDs: string[], fromSelection: boolean) => {
    if (!faceGroup || coverLoading) return
    if (mediaIDs.length !== 1) {
      setStatus(
        t(
          'people_page.selection.cover_one',
          'Mark one photo to show the person by'
        )
      )
      return
    }
    const [imageFaceID] = faceIDsOf(mediaIDs)
    if (!imageFaceID) return
    setStatus(null)
    setCover({ variables: { faceGroupID: faceGroup.id, imageFaceID } })
      .then(() => {
        if (fromSelection) clearSelection?.()
        setStatus(
          t(
            'people_page.selection.cover_set',
            'This photo now shows {{name}}',
            { name: personName }
          )
        )
      })
      .catch(() => {
        // the error link shows the error
      })
  }

  const personName =
    faceGroup?.label ??
    t('people_page.face_group.unlabeled_person', 'Unlabeled person')

  const [confirmFaces, { loading: confirmLoading }] = useMutation<
    confirmImageFaces,
    confirmImageFacesVariables
  >(CONFIRM_IMAGE_FACES_MUTATION)

  // Face recognition was right: the person is recognized by these faces
  const confirm = (imageFaceIDs: string[], fromSelection: boolean) => {
    if (imageFaceIDs.length === 0 || confirmLoading) return
    setStatus(null)
    confirmFaces({ variables: { imageFaceIDs } })
      .then(({ data }) => {
        if (fromSelection) clearSelection?.()
        setStatus(
          t(
            'people_page.selection.confirmed',
            '{{count_photos}} photos confirmed as {{name}}',
            {
              count_photos: data?.confirmImageFaces ?? imageFaceIDs.length,
              name: personName,
            }
          )
        )
      })
      .catch(() => {
        // the error link shows the error
      })
  }

  // Remove this person from the photos; other people on them stay
  const detach = (imageFaceIDs: string[], fromSelection: boolean) => {
    const count = imageFaceIDs.length
    if (count === 0 || unassignLoading) return
    setStatus(null)
    unassign({ variables: { imageFaceIDs } })
      .then(() => {
        if (fromSelection) clearSelection?.()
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

  // what can be done with the face of this person on a photo: in the bar
  // of the marked photos and in the right-click menu of a photo
  useRegisterPageMediaActions(
    t('people_page.face_action.group', 'Face'),
    faceGroup
      ? [
          ...(faceGroup.label
            ? [
                {
                  key: 'confirm',
                  label: t(
                    'people_page.face_action.confirm',
                    'Yes, this is {{name}}',
                    { name: personName }
                  ),
                  run: (mediaIDs: string[], fromSelection: boolean) =>
                    confirm(faceIDsOf(mediaIDs), fromSelection),
                },
                {
                  key: 'not-person',
                  label: t(
                    'people_page.face_action.not_person',
                    'Not {{name}}',
                    { name: personName }
                  ),
                  variant: 'negative' as const,
                  run: (mediaIDs: string[], fromSelection: boolean) =>
                    detach(faceIDsOf(mediaIDs), fromSelection),
                },
              ]
            : []),
          {
            key: 'other-person',
            label: faceGroup.label
              ? t('people_page.face_action.other_person', 'Someone else…')
              : t('people_page.face_action.who_is_it', 'Who is it?…'),
            run: (mediaIDs, fromSelection) => {
              const faceIDs = faceIDsOf(mediaIDs)
              if (faceIDs.length === 0) return
              setStatus(null)
              setAssigning({ faceIDs, fromSelection })
            },
          },
          {
            key: 'cover',
            label: t('people_page.face_action.cover', 'Use as profile picture'),
            run: chooseCover,
          },
          {
            key: 'no-face',
            label: t('people_page.face_action.no_face', 'Not a face'),
            variant: 'negative',
            run: (mediaIDs, fromSelection) =>
              dismissFaces(faceIDsOf(mediaIDs), fromSelection),
          },
        ]
      : []
  )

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

  // only an admin and who owns photos of the person change it, for everybody
  const canEdit = faceGroup?.canEdit !== false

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
          {faceGroup && canEdit && (
            <button
              type="button"
              className="ml-2 align-middle p-1 rounded text-gray-500 hover:text-[#2683ca] hover:bg-gray-100 dark:hover:bg-dark-bg2"
              title={t('people_page.person_action.rename', 'Change name')}
              aria-label={t('people_page.person_action.rename', 'Change name')}
              onClick={() => setEditLabel(true)}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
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

            saveLabel(faceGroup.id, inputValue).finally(resetLabel)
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
      </>
    )
  }

  return (
    <>
      {sameNameModal}
      {/* stays below the header while scrolling through the photos */}
      <div
        data-testid="face-group-title"
        className="sticky top-[60px] z-[9] -mx-3 px-3 lg:-mx-2 lg:px-2 pt-4 pb-3 mb-3 bg-white dark:bg-dark-bg"
      >
        <div className="mb-2">{title}</div>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <ul className="flex gap-2 flex-wrap">
            {canEdit && (
              <li>
                <Button
                  className="px-3"
                  title={t(
                    'people_page.person_action.merge_hint',
                    'Combine this person with another one that shows the same person'
                  )}
                  onClick={() =>
                    setMergeModalState(
                      MergeFaceGroupsModalState.SelectDestination
                    )
                  }
                >
                  {t('people_page.person_action.merge', 'Same person as…')}
                </Button>
              </li>
            )}
            {faceGroup && <SharePersonButtons faceGroupID={faceGroup.id} />}
            {faceGroup?.label && canEdit && (
              <li>
                <Button
                  className="px-3"
                  title={t(
                    'people_page.person_action.review_hint',
                    'Check the faces face recognition gave this person, the most doubtful first'
                  )}
                  onClick={() => navigate(`/people/${faceGroup.id}/review`)}
                >
                  {t('people_page.person_action.review', 'Check faces')}
                </Button>
              </li>
            )}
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
                    : t('people_page.person_action.pin', 'Show in menu')}
                </Button>
              </li>
            )}
            {faceGroup && (
              <li>
                <Button
                  className="px-3"
                  title={t(
                    'person_collection.person.add_hint',
                    'Put this person in a group of people, e.g. a club, with all their photos'
                  )}
                  onClick={() => setCollectionOpen(true)}
                >
                  {t('person_collection.person.add', 'Add to group of people…')}
                </Button>
                <AddToPersonCollectionModal
                  open={collectionOpen}
                  onClose={() => setCollectionOpen(false)}
                  personIDs={[faceGroup.id]}
                  ownerGroupName={faceGroup.ownerGroupName}
                  onAdded={name =>
                    setStatus(
                      t(
                        'person_collection.person.added',
                        '{{person}} is now in "{{name}}".',
                        { person: personName, name }
                      )
                    )
                  }
                />
              </li>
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
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
          {canEdit
            ? t(
                'people_page.face_action.hint',
                'Wrong face? Mark the photos, or right-click one.'
              )
            : t(
                'people_page.face_action.read_only',
                'Only an admin and who owns photos of this person can change who it is.'
              )}
        </p>
        {status && (
          <p role="status" className="mt-2 text-green-700 dark:text-green-400">
            {status}
          </p>
        )}
      </div>
      {modals}
      {faceGroup && (
        <AssignFacesModal
          open={assigning !== null}
          onClose={() => setAssigning(null)}
          imageFaceIDs={assigning?.faceIDs ?? []}
          currentFaceGroupID={faceGroup.id}
          currentOwnerGroupName={faceGroup.ownerGroupName}
          onAssigned={result => {
            if (assigning?.fromSelection) clearSelection?.()
            setAssigning(null)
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
