import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import FaceGroupTitle, {
  SET_FACE_GROUP_PINNED_MUTATION,
} from './FaceGroupTitle'
import { PINNED_FACES_QUERY } from '../../../components/layout/PinnedPeople'
import { UNASSIGN_IMAGE_FACES_MUTATION } from './faceActions'
import { MediaSelectionProvider } from '../../../components/photoGallery/mediaSelection/MediaSelectionContext'
import { usePageMediaActions } from '../../../components/photoGallery/mediaSelection/pageMediaActions'

vi.mock('../../../helpers/authentication', () => ({
  authToken: () => 'token',
}))

/** The face actions the page offers, as the selection bar shows them */
const PageActions = ({ mediaIDs }: { mediaIDs: string[] }) => {
  const { group, actions } = usePageMediaActions()
  return (
    <div role="group" aria-label={group ?? ''}>
      {actions.map(action => (
        <button key={action.key} onClick={() => action.run(mediaIDs, true)}>
          {action.label}
        </button>
      ))}
    </div>
  )
}

test('pins the person to the menu', async () => {
  const pinned = vi.fn(() => ({
    data: {
      setFaceGroupPinned: { __typename: 'FaceGroup', id: '5', pinned: true },
    },
  }))

  render(
    <MockedProvider
      mocks={[
        {
          request: {
            query: SET_FACE_GROUP_PINNED_MUTATION,
            variables: { faceGroupID: '5', pinned: true },
          },
          result: pinned,
        },
        {
          request: { query: PINNED_FACES_QUERY },
          result: { data: { myPinnedFaceGroups: [] } },
        },
      ]}
    >
      <MemoryRouter>
        <FaceGroupTitle
          faceGroup={{
            __typename: 'FaceGroup',
            id: '5',
            label: 'Samuel',
            ownerGroupName: null,
            pinned: false,
            canEdit: true,
            years: [],
            imageFaces: [],
          }}
        />
      </MemoryRouter>
    </MockedProvider>
  )

  fireEvent.click(screen.getByRole('button', { name: 'Show in menu' }))
  await waitFor(() => expect(pinned).toHaveBeenCalled())
})

test('offers to remove a pinned person from the menu', () => {
  render(
    <MockedProvider mocks={[]}>
      <MemoryRouter>
        <FaceGroupTitle
          faceGroup={{
            __typename: 'FaceGroup',
            id: '5',
            label: 'Samuel',
            ownerGroupName: null,
            pinned: true,
            canEdit: true,
            years: [],
            imageFaces: [],
          }}
        />
      </MemoryRouter>
    </MockedProvider>
  )

  expect(
    screen.getByRole('button', { name: 'Remove from menu' })
  ).toHaveAttribute('aria-pressed', 'true')
})

test('offers to take this person off the marked photos', async () => {
  const unassigned = vi.fn(() => ({ data: { unassignImageFaces: 2 } }))
  const clearSelection = vi.fn()
  const onFacesMoved = vi.fn()

  render(
    <MockedProvider
      mocks={[
        {
          request: {
            query: UNASSIGN_IMAGE_FACES_MUTATION,
            variables: { imageFaceIDs: ['11', '12'] },
          },
          result: unassigned,
        },
      ]}
    >
      <MemoryRouter>
        <MediaSelectionProvider>
          <PageActions mediaIDs={['m1', 'm2']} />
          <FaceGroupTitle
            faceGroup={{
              __typename: 'FaceGroup',
              id: '5',
              label: 'Alicia',
              ownerGroupName: null,
              pinned: false,
              canEdit: true,
              years: [],
              imageFaces: [],
            }}
            faceIDsOf={ids => ids.map(id => id.replace('m', '1'))}
            clearSelection={clearSelection}
            onFacesMoved={onFacesMoved}
          />
        </MediaSelectionProvider>
      </MemoryRouter>
    </MockedProvider>
  )

  const group = screen.getByRole('group', { name: 'Face' })
  expect(
    Array.from(group.querySelectorAll('button')).map(b => b.textContent)
  ).toEqual([
    'Yes, this is Alicia',
    'Not Alicia',
    'Someone else…',
    'Use as profile picture',
    'Not a face',
  ])
  // the person's own actions no longer act on photos
  expect(screen.queryByRole('button', { name: /Detach|Move faces/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Not Alicia' }))

  await waitFor(() => expect(unassigned).toHaveBeenCalled())
  await waitFor(() => expect(onFacesMoved).toHaveBeenCalledWith(null))
  expect(clearSelection).toHaveBeenCalled()
  expect(
    await screen.findByText('2 photos no longer show Alicia')
  ).toBeInTheDocument()
})

test('marks a person of the group photos with the group', () => {
  render(
    <MockedProvider mocks={[]}>
      <MemoryRouter>
        <FaceGroupTitle
          faceGroup={{
            __typename: 'FaceGroup',
            id: '7',
            label: 'Alicia',
            ownerGroupName: 'Family',
            pinned: false,
            canEdit: true,
            years: [],
            imageFaces: [],
          }}
        />
      </MemoryRouter>
    </MockedProvider>
  )

  expect(screen.getByTestId('owner-group-badge')).toHaveTextContent('Family')
})

test('who may not change the person sees no buttons to', () => {
  render(
    <MockedProvider mocks={[]}>
      <MemoryRouter>
        <FaceGroupTitle
          faceGroup={{
            __typename: 'FaceGroup',
            id: '5',
            label: 'Samuel',
            ownerGroupName: null,
            pinned: false,
            canEdit: false,
            years: [],
            imageFaces: [],
          }}
        />
      </MemoryRouter>
    </MockedProvider>
  )

  expect(screen.queryByRole('button', { name: 'Change name' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Same person as…' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Check faces' })).toBeNull()
  expect(
    screen.getByText(/Only an admin and who owns photos/)
  ).toBeInTheDocument()
  expect(
    screen.getByRole('button', { name: 'Show in menu' })
  ).toBeInTheDocument()
})
