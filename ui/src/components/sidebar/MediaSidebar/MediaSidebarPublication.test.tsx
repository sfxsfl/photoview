import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MockedProvider } from '@apollo/client/testing'
import MediaSidebarPublication, {
  MEDIA_PUBLICATION_QUERY,
  UNPUBLISH_MEDIA_MUTATION,
} from './MediaSidebarPublication'

const publicationMock = (canUndo: boolean) => ({
  request: { query: MEDIA_PUBLICATION_QUERY, variables: { id: '5' } },
  result: {
    data: {
      media: {
        __typename: 'Media',
        id: '5',
        publication: {
          __typename: 'MediaPublication',
          ownerName: 'stefan',
          originFolder: canUndo ? '/photos/Bilder/Stefan/WhatsApp' : null,
          canUndo,
        },
      },
    },
  },
})

test('who shared the photo can make it private again', async () => {
  const unpublish = vi.fn(() => ({
    data: { unpublishMedia: { __typename: 'MoveMediaResult', failed: [] } },
  }))
  render(
    <MockedProvider
      mocks={[
        publicationMock(true),
        {
          request: {
            query: UNPUBLISH_MEDIA_MUTATION,
            variables: { ids: ['5'] },
          },
          result: unpublish,
        },
      ]}
      addTypename={false}
    >
      <MediaSidebarPublication mediaID="5" />
    </MockedProvider>
  )
  await waitFor(() =>
    expect(screen.getByTestId('media-publication')).toHaveTextContent(
      'Shared by stefan'
    )
  )
  expect(screen.getByText(/Bilder\/Stefan\/WhatsApp/)).toBeInTheDocument()
  fireEvent.click(screen.getByTestId('media-unpublish'))
  await waitFor(() => expect(unpublish).toHaveBeenCalled())
  await waitFor(() =>
    expect(screen.getByText(/back in its folder/)).toBeInTheDocument()
  )
})

test('other members only see who shared it', async () => {
  render(
    <MockedProvider mocks={[publicationMock(false)]} addTypename={false}>
      <MediaSidebarPublication mediaID="5" />
    </MockedProvider>
  )
  await waitFor(() =>
    expect(screen.getByTestId('media-publication')).toBeInTheDocument()
  )
  expect(screen.queryByTestId('media-unpublish')).not.toBeInTheDocument()
  expect(screen.queryByText(/WhatsApp/)).not.toBeInTheDocument()
})
