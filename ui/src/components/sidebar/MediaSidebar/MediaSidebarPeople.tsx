import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useApolloClient, useMutation } from '@apollo/client'
import styled from 'styled-components'
import FaceCircleImage from '../../../Pages/PeoplePage/FaceCircleImage'
import { SidebarSection, SidebarSectionTitle } from '../SidebarComponents'
import { MediaSidebarMedia, SIDEBAR_MEDIA_QUERY } from './MediaSidebar'
import { sidebarMediaQuery_media_faces } from './__generated__/sidebarMediaQuery'

import { ReactComponent as PeopleDotsIcon } from './icons/peopleDotsIcon.svg'
import { Menu } from '@headlessui/react'
import { Button } from '../../../primitives/form/Input'
import { ArrowPopoverPanel } from '../Sharing'
import { tailwindClassNames } from '../../../helpers/utils'
import AssignFacesModal from '../../../Pages/PeoplePage/SingleFaceGroup/AssignFacesModal'
import {
  setHighlightedFace,
  useHighlightedFace,
} from '../../facesOverlay/faceHighlight'
import AddPeopleModal from '../../../Pages/PeoplePage/SingleFaceGroup/AddPeopleModal'
import {
  CONFIRM_IMAGE_FACES_MUTATION,
  DISMISS_IMAGE_FACES_MUTATION,
  UNASSIGN_IMAGE_FACES_MUTATION,
} from '../../../Pages/PeoplePage/SingleFaceGroup/faceActions'
import {
  unassignImageFaces,
  unassignImageFacesVariables,
} from '../../../Pages/PeoplePage/SingleFaceGroup/__generated__/unassignImageFaces'
import {
  dismissImageFaces,
  dismissImageFacesVariables,
} from '../../../Pages/PeoplePage/SingleFaceGroup/__generated__/dismissImageFaces'
import MediaFaceAnalysis from './MediaFaceAnalysis'
import {
  confirmImageFaces,
  confirmImageFacesVariables,
} from '../../../Pages/PeoplePage/SingleFaceGroup/__generated__/confirmImageFaces'
import OwnerGroupBadge from '../../../Pages/PeoplePage/OwnerGroupBadge'
import Modal from '../../../primitives/Modal'
import AddToPersonCollectionModal from '../../../Pages/PersonCollectionPage/AddToPersonCollectionModal'
import {
  PERSON_COLLECTION_REFETCH,
  REMOVE_FROM_PERSON_COLLECTION_MUTATION,
} from '../../../Pages/PersonCollectionPage/personCollectionQueries'
import {
  removeFromPersonCollection,
  removeFromPersonCollectionVariables,
} from '../../../Pages/PersonCollectionPage/__generated__/removeFromPersonCollection'

type PersonMoreMenuItemProps = {
  label: string
  className?: string
  onClick(): void
}

const PersonMoreMenuItem = ({
  label,
  className,
  onClick,
}: PersonMoreMenuItemProps) => {
  return (
    <Menu.Item>
      {({ active }) => (
        <button
          onClick={onClick}
          className={tailwindClassNames(
            `whitespace-normal w-full block py-1 cursor-pointer ${
              active ? 'bg-gray-50 text-black' : 'text-gray-700'
            }`,
            className
          )}
        >
          {label}
        </button>
      )}
    </Menu.Item>
  )
}

type PersonMoreMenuProps = {
  face: sidebarMediaQuery_media_faces
  className?: string
  menuFlipped: boolean
}

/**
 * What can be done with this face on this photo. Renaming or merging the
 * person is done on the person's page: it changes all their photos.
 */
const PersonMoreMenu = ({
  menuFlipped,
  face,
  className,
}: PersonMoreMenuProps) => {
  const { t } = useTranslation()

  const [assignOpen, setAssignOpen] = useState(false)
  const client = useApolloClient()

  const refetchQueries = [
    { query: SIDEBAR_MEDIA_QUERY, variables: { id: face.media.id } },
    'myFaces',
    'pinnedFaces',
  ]

  const [unassign] = useMutation<
    unassignImageFaces,
    unassignImageFacesVariables
  >(UNASSIGN_IMAGE_FACES_MUTATION, { refetchQueries })

  const [dismiss] = useMutation<dismissImageFaces, dismissImageFacesVariables>(
    DISMISS_IMAGE_FACES_MUTATION,
    { refetchQueries }
  )

  const [confirm] = useMutation<confirmImageFaces, confirmImageFacesVariables>(
    CONFIRM_IMAGE_FACES_MUTATION,
    {
      refetchQueries: [
        { query: SIDEBAR_MEDIA_QUERY, variables: { id: face.media.id } },
      ],
    }
  )

  const ignoreError = () => {
    // the error link shows the error
  }
  const variables = { imageFaceIDs: [face.id] }
  const label = face.faceGroup.label

  const items: { key: string; label: string; onClick(): void }[] = []
  if (label && !face.manual && !face.confirmed) {
    items.push({
      key: 'confirm',
      label: t('people_page.face_action.confirm', 'Yes, this is {{name}}', {
        name: label,
      }),
      onClick: () => confirm({ variables }).catch(ignoreError),
    })
  }
  if (label && !face.manual) {
    items.push({
      key: 'not-person',
      label: t('people_page.face_action.not_person', 'Not {{name}}', {
        name: label,
      }),
      onClick: () => unassign({ variables }).catch(ignoreError),
    })
  }
  items.push({
    key: 'other-person',
    label: label
      ? t('people_page.face_action.other_person', 'Someone else…')
      : t('people_page.face_action.who_is_it', 'Who is it?…'),
    onClick: () => setAssignOpen(true),
  })
  items.push(
    face.manual
      ? {
          key: 'remove',
          label: t(
            'people_page.face_action.remove_person',
            'Remove from photo'
          ),
          onClick: () => dismiss({ variables }).catch(ignoreError),
        }
      : {
          key: 'no-face',
          label: t('people_page.face_action.no_face', 'Not a face'),
          onClick: () => dismiss({ variables }).catch(ignoreError),
        }
  )

  return (
    <>
      <Menu
        as="div"
        className={tailwindClassNames('relative inline-block', className)}
      >
        <Menu.Button
          as={Button}
          className="px-1.5 py-1.5 align-middle ml-1"
          aria-label={t('people_page.face_action.menu', 'Face actions')}
        >
          <PeopleDotsIcon className="text-gray-500" />
        </Menu.Button>
        <Menu.Items className="">
          <ArrowPopoverPanel width={200} flipped={menuFlipped}>
            {items.map((item, i) => (
              <PersonMoreMenuItem
                key={item.key}
                onClick={item.onClick}
                className={i < items.length - 1 ? 'border-b' : undefined}
                label={item.label}
              />
            ))}
          </ArrowPopoverPanel>
        </Menu.Items>
      </Menu>
      <AssignFacesModal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        imageFaceIDs={[face.id]}
        currentFaceGroupID={face.faceGroup.id}
        currentOwnerGroupName={face.faceGroup.ownerGroupName}
        onAssigned={() => {
          setAssignOpen(false)
          client.refetchQueries({ include: [SIDEBAR_MEDIA_QUERY] })
        }}
      />
    </>
  )
}

const FaceImagesCount = styled.span.attrs({
  className:
    'bg-gray-100 text-gray-900 dark:bg-gray-400 dark:text-black text-sm px-1 mr-1 rounded-md',
})``

type MediaSidebarFaceProps = {
  face: sidebarMediaQuery_media_faces
  menuFlipped: boolean
  canEdit: boolean
}

const MediaSidebarPerson = ({
  face,
  menuFlipped,
  canEdit,
}: MediaSidebarFaceProps) => {
  const { t } = useTranslation()
  const link = `/people/${face.faceGroup.id}`
  // pointed at here or on the big photo beside the panel
  const marked = useHighlightedFace() === face.id

  return (
    <li
      className={`flex flex-col items-center min-w-0 rounded-lg p-1 transition-colors ${
        marked ? 'bg-blue-100 dark:bg-blue-900/50' : ''
      }`}
      data-testid="sidebar-person"
      data-face-id={face.id}
      data-marked={marked || undefined}
      onMouseEnter={() => setHighlightedFace(face.id)}
      onMouseLeave={() => setHighlightedFace(null)}
    >
      <Link to={link}>
        <FaceCircleImage imageFace={face} selectable={true} size="92px" />
      </Link>
      <Link
        to={link}
        title={face.faceGroup.label ?? undefined}
        className={`mt-1 text-sm max-w-full whitespace-nowrap overflow-hidden text-ellipsis hover:text-[#2683ca] ${
          face.faceGroup.label ? '' : 'text-gray-500 dark:text-gray-400'
        }`}
      >
        <FaceImagesCount>{face.faceGroup.imageFaceCount}</FaceImagesCount>
        {face.faceGroup.label ??
          t('people_page.face_group.unlabeled', 'Unlabeled')}
        {face.faceGroup.label && !face.manual && !face.confirmed && (
          <span
            className="text-gray-500 dark:text-gray-400"
            title={t(
              'sidebar.people.recognized',
              'Recognized automatically: confirm it in the menu, or choose someone else'
            )}
            data-testid="face-unconfirmed"
          >
            {' ?'}
          </span>
        )}
      </Link>
      {(face.faceGroup.ownerGroupName || canEdit) && (
        <div className="whitespace-nowrap flex items-center">
          {face.faceGroup.ownerGroupName && (
            <OwnerGroupBadge name={face.faceGroup.ownerGroupName} />
          )}
          {canEdit && <PersonMoreMenu menuFlipped={menuFlipped} face={face} />}
        </div>
      )}
    </li>
  )
}

type MediaSidebarFacesProps = {
  media: MediaSidebarMedia
}

/**
 * Takes all faces without a name off a photo, e.g. strangers on a group
 * photo: the people with a name stay, and the faces are not found again.
 */
const RemoveUnnamedFaces = ({ media }: MediaSidebarFacesProps) => {
  const { t } = useTranslation()
  const [confirm, setConfirm] = useState(false)
  const [dismiss, { loading }] = useMutation<
    dismissImageFaces,
    dismissImageFacesVariables
  >(DISMISS_IMAGE_FACES_MUTATION, {
    refetchQueries: [
      { query: SIDEBAR_MEDIA_QUERY, variables: { id: media.id } },
      'myFaces',
      'pinnedFaces',
    ],
  })

  const unnamed = (media.faces ?? []).filter(
    face => !face.faceGroup.label && !face.manual
  )
  if (unnamed.length === 0) return null
  const named = (media.faces ?? []).filter(face => face.faceGroup.label).length

  return (
    <>
      <Button
        className="px-3"
        variant="negative"
        disabled={loading}
        onClick={() => setConfirm(true)}
      >
        {t(
          'people_page.remove_unnamed.button',
          'Remove faces without a name ({{count}})',
          { count: unnamed.length }
        )}
      </Button>
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t(
          'people_page.remove_unnamed.title',
          'Remove faces without a name'
        )}
        description={
          <span className="block max-w-[480px]">
            {t(
              'people_page.remove_unnamed.description',
              'Take the {{count}} faces without a name off this photo? The {{named}} people with a name stay. The faces are not found on this photo again; other photos stay as they are.',
              { count: unnamed.length, named }
            )}
          </span>
        }
        actions={[
          {
            key: 'cancel',
            label: t('general.action.cancel', 'Cancel'),
            onClick: () => setConfirm(false),
          },
          {
            key: 'remove',
            label: t('people_page.remove_unnamed.confirm', 'Remove'),
            variant: 'negative',
            onClick: () => {
              setConfirm(false)
              dismiss({
                variables: { imageFaceIDs: unnamed.map(face => face.id) },
              }).catch(() => {
                // the error link shows the error
              })
            },
          },
        ]}
      />
    </>
  )
}

/** The groups of people the photo was added to by hand. */
const MediaSidebarPersonCollections = ({
  media,
  canEdit,
}: MediaSidebarFacesProps & { canEdit: boolean }) => {
  const { t } = useTranslation()
  const [adding, setAdding] = useState(false)
  const [remove] = useMutation<
    removeFromPersonCollection,
    removeFromPersonCollectionVariables
  >(REMOVE_FROM_PERSON_COLLECTION_MUTATION, {
    refetchQueries: PERSON_COLLECTION_REFETCH,
  })

  const collections = media.personCollections ?? []
  if (collections.length === 0 && !canEdit) return null

  return (
    <div className="px-4 mt-4" data-testid="sidebar-person-collections">
      <h3 className="text-sm font-semibold mb-1">
        {t('sidebar.people.collections', 'Groups of people')}
      </h3>
      {collections.length > 0 && (
        <ul className="flex flex-wrap gap-2 mb-2">
          {collections.map(c => (
            <li
              key={c.id}
              className="flex items-center rounded-full bg-gray-100 dark:bg-dark-bg2 text-sm pl-3"
            >
              <Link
                to={`/person-collections/${c.id}`}
                className="hover:text-[#2683ca]"
              >
                {c.name}
              </Link>
              {canEdit ? (
                <button
                  type="button"
                  className="px-2 text-gray-500 hover:text-red-600"
                  title={t(
                    'person_collection.sidebar.remove',
                    'Remove the photo from "{{name}}"',
                    { name: c.name }
                  )}
                  aria-label={t(
                    'person_collection.sidebar.remove',
                    'Remove the photo from "{{name}}"',
                    { name: c.name }
                  )}
                  onClick={() =>
                    remove({
                      variables: {
                        id: c.id,
                        personIds: [],
                        mediaIds: [media.id],
                      },
                    }).catch(() => {
                      // the error link shows the error
                    })
                  }
                >
                  ×
                </button>
              ) : (
                <span className="pr-3" />
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <>
          <Button className="px-3" onClick={() => setAdding(true)}>
            {t('person_collection.sidebar.add', 'Add to group of people…')}
          </Button>
          <AddToPersonCollectionModal
            open={adding}
            onClose={() => setAdding(false)}
            mediaIDs={[media.id]}
            excludeIDs={collections.map(c => c.id)}
          />
        </>
      )}
    </div>
  )
}

const MediaSidebarPeople = ({ media }: MediaSidebarFacesProps) => {
  const { t } = useTranslation()
  const [adding, setAdding] = useState(false)

  const faces = media.faces ?? []
  const canEdit = media.canEditFaces === true

  if (
    faces.length == 0 &&
    !canEdit &&
    (media.personCollections ?? []).length == 0
  )
    return null

  return (
    <SidebarSection>
      <SidebarSectionTitle>
        {t('sidebar.people.title', 'People')}
      </SidebarSectionTitle>
      {faces.length > 0 && (
        <ul className="grid grid-cols-3 gap-4 px-4">
          {faces.map((face, i) => (
            <MediaSidebarPerson
              key={face.id}
              face={face}
              menuFlipped={i % 3 == 0}
              canEdit={canEdit}
            />
          ))}
        </ul>
      )}
      {!canEdit && faces.length > 0 && (
        <p
          className="px-4 mt-3 text-sm text-gray-600 dark:text-gray-400"
          data-testid="faces-other-group"
        >
          {t(
            'sidebar.people.not_owner',
            'Only an admin and the owner of this photo can change who is on it.'
          )}
        </p>
      )}
      {canEdit && (
        <div className="px-4 mt-3 flex flex-wrap gap-2">
          <Button className="px-3" onClick={() => setAdding(true)}>
            {t('people_page.add_person.button', '+ Add person')}
          </Button>
          <RemoveUnnamedFaces media={media} />
          <AddPeopleModal
            open={adding}
            onClose={() => setAdding(false)}
            mediaID={media.id}
            ownerGroupName={media.faceOwnerGroupName ?? null}
            excludeFaceGroupIDs={faces.map(face => face.faceGroup.id)}
            onAdded={() => setAdding(false)}
          />
        </div>
      )}
      {canEdit && (
        <MediaFaceAnalysis
          media={media}
          faceCount={faces.filter(face => !face.manual).length}
        />
      )}
      <MediaSidebarPersonCollections media={media} canEdit={canEdit} />
    </SidebarSection>
  )
}

export default MediaSidebarPeople
