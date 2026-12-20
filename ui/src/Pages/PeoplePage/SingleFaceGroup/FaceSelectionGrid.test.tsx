import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import FaceSelectionGrid, {
  UNASSIGN_IMAGE_FACES_MUTATION,
} from './FaceSelectionGrid'
import { ASSIGN_IMAGE_FACES_MUTATION } from './AssignFacesModal'
import { MY_FACES_QUERY } from '../PeoplePage'
import { MediaType } from '../../../__generated__/globalTypes'
import { singleFaceGroup_faceGroup_imageFaces } from './__generated__/singleFaceGroup'

beforeAll(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    vi.fn(() => ({ observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() }))
  )
})

const face = (
  id: string,
  title: string
): singleFaceGroup_faceGroup_imageFaces => ({
  __typename: 'ImageFace' as const,
  id,
  rectangle: {
    __typename: 'FaceRectangle' as const,
    minX: 0.2,
    maxX: 0.4,
    minY: 0.2,
    maxY: 0.4,
  },
  media: {
    __typename: 'Media' as const,
    id: `m${id}`,
    type: MediaType.Photo,
    title,
    blurhash: null,
    thumbnail: {
      __typename: 'MediaURL' as const,
      url: '/photo/t.jpg',
      width: 1024,
      height: 768,
    },
    highRes: { __typename: 'MediaURL' as const, url: '/photo/h.jpg' },
    favorite: false,
  },
})

test('removes the selected faces from the person', async () => {
  const done = vi.fn()
  const unassigned = vi.fn(() => ({ data: { unassignImageFaces: 2 } }))
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)

  render(
    <MockedProvider
      mocks={[
        {
          request: {
            query: UNASSIGN_IMAGE_FACES_MUTATION,
            variables: { imageFaceIDs: ['1', '3'] },
          },
          result: unassigned,
        },
      ]}
    >
      <FaceSelectionGrid
        faceGroupID="7"
        personName="Lena U."
        imageFaces={[
          face('1', 'a.jpg'),
          face('2', 'b.jpg'),
          face('3', 'c.jpg'),
        ]}
        onDone={done}
      />
    </MockedProvider>
  )

  const button = screen.getByRole('button', { name: 'Not Lena U. (0)' })
  expect(button).toBeDisabled()

  fireEvent.click(screen.getByRole('button', { name: 'a.jpg' }))
  fireEvent.click(screen.getByRole('button', { name: 'c.jpg' }))
  expect(screen.getByText('2 selected')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Not Lena U. (2)' }))

  expect(confirm).toHaveBeenCalled()
  await waitFor(() => expect(unassigned).toHaveBeenCalled())
  await waitFor(() => expect(done).toHaveBeenCalled())
  confirm.mockRestore()
})

test('assigns the selected faces to a new person', async () => {
  const assigned = vi.fn(() => ({
    data: {
      assignImageFaces: {
        __typename: 'AssignImageFacesResult',
        faceGroup: { __typename: 'FaceGroup', id: '9', label: 'Alicia' },
        moved: 1,
        skipped: 1,
      },
    },
  }))

  render(
    <MockedProvider
      mocks={[
        {
          request: { query: MY_FACES_QUERY },
          result: { data: { myFaceGroups: [] } },
        },
        {
          request: { query: MY_FACES_QUERY },
          result: { data: { myFaceGroups: [] } },
        },
        {
          request: {
            query: ASSIGN_IMAGE_FACES_MUTATION,
            variables: { imageFaceIDs: ['2', '3'], label: 'Alicia' },
          },
          result: assigned,
        },
      ]}
    >
      <FaceSelectionGrid
        faceGroupID="7"
        personName="Lena U."
        imageFaces={[
          face('1', 'a.jpg'),
          face('2', 'b.jpg'),
          face('3', 'c.jpg'),
        ]}
        onDone={() => undefined}
      />
    </MockedProvider>
  )

  fireEvent.click(screen.getByRole('button', { name: 'b.jpg' }))
  fireEvent.click(screen.getByRole('button', { name: 'c.jpg' }))
  fireEvent.click(
    screen.getByRole('button', { name: 'Assign to another person…' })
  )

  fireEvent.change(await screen.findByPlaceholderText('Name of the person'), {
    target: { value: 'Alicia' },
  })
  fireEvent.click(screen.getByRole('button', { name: /New person "Alicia"/ }))

  await waitFor(() => expect(assigned).toHaveBeenCalled())
  expect(
    await screen.findByText(
      '1 assigned to Alicia; 1 skipped, because Alicia is already marked on that photo'
    )
  ).toBeInTheDocument()
})
