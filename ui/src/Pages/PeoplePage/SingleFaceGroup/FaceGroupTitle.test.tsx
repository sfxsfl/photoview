import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import FaceGroupTitle, {
  SET_FACE_GROUP_PINNED_MUTATION,
} from './FaceGroupTitle'
import { PINNED_FACES_QUERY } from '../../../components/layout/PinnedPeople'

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
            pinned: false,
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
            pinned: true,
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
