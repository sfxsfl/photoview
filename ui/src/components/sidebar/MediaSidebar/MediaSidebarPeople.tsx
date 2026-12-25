import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useApolloClient, useMutation } from '@apollo/client'
import FaceCircleImage from '../../../Pages/PeoplePage/FaceCircleImage'
import { SidebarSection, SidebarSectionTitle } from '../SidebarComponents'
import { MediaSidebarMedia, SIDEBAR_MEDIA_QUERY } from './MediaSidebar'
import { sidebarMediaQuery_media_faces } from './__generated__/sidebarMediaQuery'

import { ReactComponent as PeopleDotsIcon } from './icons/peopleDotsIcon.svg'
import { Menu } from '@headlessui/react'
import { Button } from '../../../primitives/form/Input'
import { ArrowPopoverPanel } from '../Sharing'
import { tailwindClassNames } from '../../../helpers/utils'
import MergeFaceGroupsModal, {
  MergeFaceGroupsModalState,
} from '../../../Pages/PeoplePage/SingleFaceGroup/MergeFaceGroupsModal'
import AssignFacesModal from '../../../Pages/PeoplePage/SingleFaceGroup/AssignFacesModal'
import { UNASSIGN_IMAGE_FACES_MUTATION } from '../../../Pages/PeoplePage/SingleFaceGroup/faceActions'
import {
  unassignImageFaces,
  unassignImageFacesVariables,
} from '../../../Pages/PeoplePage/SingleFaceGroup/__generated__/unassignImageFaces'
import { FaceDetails } from '../../../Pages/PeoplePage/PeoplePage'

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
  setChangeLabel: React.Dispatch<React.SetStateAction<boolean>>
  className?: string
  menuFlipped: boolean
}

const PersonMoreMenu = ({
  menuFlipped,
  face,
  setChangeLabel,
  className,
}: PersonMoreMenuProps) => {
  const { t } = useTranslation()

  const [mergeModalState, setMergeModalState] = useState(
    MergeFaceGroupsModalState.Closed
  )
  const [assignOpen, setAssignOpen] = useState(false)
  const client = useApolloClient()

  const refetchQueries = [
    {
      query: SIDEBAR_MEDIA_QUERY,
      variables: {
        id: face.media.id,
      },
    },
  ]

  const [unassign] = useMutation<
    unassignImageFaces,
    unassignImageFacesVariables
  >(UNASSIGN_IMAGE_FACES_MUTATION, {
    refetchQueries: [...refetchQueries, 'myFaces', 'pinnedFaces'],
  })

  const personName =
    face.faceGroup.label ??
    t('people_page.face_group.unlabeled_person', 'Unlabeled person')

  const modals = (
    <>
      <MergeFaceGroupsModal
        preselectedDestinationFaceGroup={face.faceGroup}
        state={mergeModalState}
        setState={setMergeModalState}
        refetchQueries={refetchQueries}
      />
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

  return (
    <>
      <Menu
        as="div"
        className={tailwindClassNames('relative inline-block', className)}
      >
        <Menu.Button as={Button} className="px-1.5 py-1.5 align-middle ml-1">
          <PeopleDotsIcon className="text-gray-500" />
        </Menu.Button>
        <Menu.Items className="">
          <ArrowPopoverPanel width={200} flipped={menuFlipped}>
            <PersonMoreMenuItem
              onClick={() => setChangeLabel(true)}
              className="border-b"
              label={t('people_page.person_action.rename', 'Change name')}
            />
            <PersonMoreMenuItem
              onClick={() =>
                setMergeModalState(MergeFaceGroupsModalState.SelectDestination)
              }
              className="border-b"
              label={t('people_page.person_action.merge', 'Same person as…')}
            />
            <PersonMoreMenuItem
              onClick={() =>
                unassign({ variables: { imageFaceIDs: [face.id] } }).catch(
                  () => {
                    // the error link shows the error
                  }
                )
              }
              className="border-b"
              label={t('people_page.face_action.not_person', 'Not {{name}}', {
                name: personName,
              })}
            />
            <PersonMoreMenuItem
              onClick={() => setAssignOpen(true)}
              label={t('people_page.face_action.other_person', 'Someone else…')}
            />
          </ArrowPopoverPanel>
        </Menu.Items>
      </Menu>
      {modals}
    </>
  )
}

type MediaSidebarFaceProps = {
  face: sidebarMediaQuery_media_faces
  menuFlipped: boolean
}

const MediaSidebarPerson = ({ face, menuFlipped }: MediaSidebarFaceProps) => {
  const [changeLabel, setChangeLabel] = useState(false)

  return (
    <li className="flex flex-col items-center">
      <Link to={`/people/${face.faceGroup.id}`}>
        <FaceCircleImage imageFace={face} selectable={true} size="92px" />
      </Link>
      <div className="mt-1 whitespace-nowrap">
        <FaceDetails
          className="text-sm max-w-[80px] align-middle"
          textFieldClassName="w-[100px]"
          group={face.faceGroup}
          editLabel={changeLabel}
          setEditLabel={setChangeLabel}
        />
        {!changeLabel && (
          <PersonMoreMenu
            menuFlipped={menuFlipped}
            className="pl-0.5"
            face={face}
            setChangeLabel={setChangeLabel}
          />
        )}
      </div>
    </li>
  )
}

type MediaSidebarFacesProps = {
  media: MediaSidebarMedia
}

const MediaSidebarPeople = ({ media }: MediaSidebarFacesProps) => {
  const { t } = useTranslation()

  const faceElms = (media.faces ?? []).map((face, i) => (
    <MediaSidebarPerson key={face.id} face={face} menuFlipped={i % 3 == 0} />
  ))

  if (faceElms.length == 0) return null

  return (
    <SidebarSection>
      <SidebarSectionTitle>
        {t('sidebar.people.title', 'People')}
      </SidebarSectionTitle>
      <ul className="grid grid-cols-3 gap-4 px-4">{faceElms}</ul>
    </SidebarSection>
  )
}

export default MediaSidebarPeople
