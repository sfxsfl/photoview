import React from 'react'
import { MockedProvider } from '@apollo/client/testing'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import PinnedPeople, { PINNED_FACES_QUERY } from './PinnedPeople'

const person = (id: string, label: string | null) => ({
  __typename: 'FaceGroup',
  id,
  label,
  imageFaces: [
    {
      __typename: 'ImageFace',
      id: `face-${id}`,
      rectangle: {
        __typename: 'FaceRectangle',
        minX: 0.2,
        maxX: 0.4,
        minY: 0.2,
        maxY: 0.4,
      },
      media: {
        __typename: 'Media',
        id: `media-${id}`,
        title: 'photo.jpg',
        thumbnail: {
          __typename: 'MediaURL',
          url: '/photo/thumb.jpg',
          width: 1024,
          height: 768,
        },
      },
    },
  ],
})

const renderWith = (people: ReturnType<typeof person>[]) =>
  render(
    <MockedProvider
      mocks={[
        {
          request: { query: PINNED_FACES_QUERY },
          result: { data: { myPinnedFaceGroups: people } },
        },
      ]}
    >
      <MemoryRouter>
        <ul>
          <PinnedPeople separator={<hr data-testid="separator" />} />
        </ul>
      </MemoryRouter>
    </MockedProvider>
  )

test('lists the pinned people as links, after a separator', async () => {
  renderWith([person('7', 'Samuel'), person('9', null)])

  expect(await screen.findByText('Samuel')).toBeInTheDocument()
  expect(screen.getByText('Samuel').closest('a')).toHaveAttribute(
    'href',
    '/people/7'
  )
  expect(screen.getByText('Unlabeled')).toBeInTheDocument()
  expect(screen.getByTestId('separator')).toBeInTheDocument()
})

test('shows nothing, not even the separator, without pinned people', async () => {
  renderWith([])

  await new Promise(resolve => setTimeout(resolve, 0))
  expect(screen.queryByTestId('separator')).not.toBeInTheDocument()
})
