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
import OwnerGroupBadge from '../../../Pages/PeoplePage/OwnerGroupBadge'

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

  const ignoreError = () => {
    // the error link shows the error
  }
  const variables = { imageFaceIDs: [face.id] }
  const label = face.faceGroup.label

  const items: { key: string; label: string; onClick(): void }[] = []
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

  return (
    <li
      className="flex flex-col items-center min-w-0"
      data-testid="sidebar-person"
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

const MediaSidebarPeople = ({ media }: MediaSidebarFacesProps) => {
  const { t } = useTranslation()
  const [adding, setAdding] = useState(false)
  const client = useApolloClient()

  const faces = media.faces ?? []
  const canEdit = media.canEditFaces === true

  if (faces.length == 0 && !canEdit) return null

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
      {canEdit && (
        <div className="px-4 mt-3">
          <Button className="px-3" onClick={() => setAdding(true)}>
            {t('people_page.add_person.button', '+ Add person')}
          </Button>
          <AssignFacesModal
            open={adding}
            onClose={() => setAdding(false)}
            imageFaceIDs={[]}
            addToMediaID={media.id}
            currentOwnerGroupName={media.faceOwnerGroupName ?? null}
            excludeFaceGroupIDs={faces.map(face => face.faceGroup.id)}
            onAssigned={() => {
              setAdding(false)
              client.refetchQueries({ include: [SIDEBAR_MEDIA_QUERY] })
            }}
          />
        </div>
      )}
    </SidebarSection>
  )
}

export default MediaSidebarPeople
