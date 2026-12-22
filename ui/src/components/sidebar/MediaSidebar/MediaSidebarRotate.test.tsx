import React from 'react'
import {
  render,
  screen,
  waitForElementToBeRemoved,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MockedProvider } from '@apollo/client/testing'
import MediaSidebarRotate, { ROTATE_MEDIA_MUTATION } from './MediaSidebarRotate'
import { MediaType } from '../../../__generated__/globalTypes'
import { authToken } from '../../../helpers/authentication'

vi.mock('../../../helpers/authentication', () => ({
  authToken: vi.fn(),
}))

const token = vi.mocked(authToken)

const rotated = (degrees: number, rotation: number) => ({
  request: {
    query: ROTATE_MEDIA_MUTATION,
    variables: { mediaId: '5', degrees },
  },
  result: {
    data: {
      rotateMedia: {
        __typename: 'Media',
        id: '5',
        rotation,
        blurhash: null,
        thumbnail: {
          __typename: 'MediaURL',
          url: '/api/photo/thumbnail_new.jpg',
          width: 768,
          height: 1024,
        },
        highRes: {
          __typename: 'MediaURL',
          url: '/api/photo/highres_new.jpg',
          width: 3000,
          height: 4000,
        },
        faces: [],
      },
    },
  },
})

test('rotates a photo left and right', async () => {
  token.mockReturnValue('token')
  const right = { ...rotated(90, 90), delay: 100 }
  const left = rotated(-90, 0)

  render(
    <MockedProvider mocks={[right, left]}>
      <MediaSidebarRotate media={{ id: '5', type: MediaType.Photo }} />
    </MockedProvider>
  )

  await userEvent.click(screen.getByRole('button', { name: 'Rotate right' }))
  expect(await screen.findByText('Rotating…')).toBeInTheDocument()
  await waitForElementToBeRemoved(() => screen.queryByText('Rotating…'))
  await userEvent.click(screen.getByRole('button', { name: 'Rotate left' }))
  expect(screen.queryByRole('alert')).toBeNull()
})

test('shows why a rotation failed', async () => {
  token.mockReturnValue('token')

  render(
    <MockedProvider
      mocks={[
        {
          request: {
            query: ROTATE_MEDIA_MUTATION,
            variables: { mediaId: '5', degrees: 90 },
          },
          error: new Error('forbidden'),
        },
      ]}
    >
      <MediaSidebarRotate media={{ id: '5', type: MediaType.Photo }} />
    </MockedProvider>
  )

  await userEvent.click(screen.getByRole('button', { name: 'Rotate right' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Only the owner of the album can rotate this photo.'
  )
})

test('is hidden for videos and without login', () => {
  token.mockReturnValue('token')
  const { rerender } = render(
    <MockedProvider mocks={[]}>
      <MediaSidebarRotate media={{ id: '5', type: MediaType.Video }} />
    </MockedProvider>
  )
  expect(screen.queryByTestId('media-rotate')).toBeNull()

  token.mockReturnValue(undefined)
  rerender(
    <MockedProvider mocks={[]}>
      <MediaSidebarRotate media={{ id: '5', type: MediaType.Photo }} />
    </MockedProvider>
  )
  expect(screen.queryByTestId('media-rotate')).toBeNull()
})
