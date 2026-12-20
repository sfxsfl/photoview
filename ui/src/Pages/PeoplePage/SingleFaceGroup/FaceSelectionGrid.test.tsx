import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import FaceSelectionGrid, {
  UNASSIGN_IMAGE_FACES_MUTATION,
} from './FaceSelectionGrid'

const face = (id: string, title: string) => ({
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
    type: 'Photo',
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
        personName="Lena U."
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        imageFaces={
          [face('1', 'a.jpg'), face('2', 'b.jpg'), face('3', 'c.jpg')] as any
        }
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
