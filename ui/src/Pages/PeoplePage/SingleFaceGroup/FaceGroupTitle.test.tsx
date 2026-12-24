import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import FaceGroupTitle, {
  SET_FACE_GROUP_PINNED_MUTATION,
} from './FaceGroupTitle'
import { PINNED_FACES_QUERY } from '../../../components/layout/PinnedPeople'
import { UNASSIGN_IMAGE_FACES_MUTATION } from './faceActions'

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
            years: [],
            imageFaces: [],
          }}
        />
      </MemoryRouter>
    </MockedProvider>
  )

  fireEvent.click(screen.getByRole('button', { name: 'Pin to menu' }))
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

test('detaches only this person from the marked photos', async () => {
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
        <FaceGroupTitle
          faceGroup={{
            __typename: 'FaceGroup',
            id: '5',
            label: 'Alicia',
            ownerGroupName: null,
            pinned: false,
            years: [],
            imageFaces: [],
          }}
          selectedImageFaceIDs={['11', '12']}
          clearSelection={clearSelection}
          onFacesMoved={onFacesMoved}
        />
      </MemoryRouter>
    </MockedProvider>
  )

  fireEvent.click(screen.getByRole('button', { name: 'Detach images (2)' }))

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
            years: [],
            imageFaces: [],
          }}
        />
      </MemoryRouter>
    </MockedProvider>
  )

  expect(screen.getByTestId('owner-group-badge')).toHaveTextContent('Family')
})
