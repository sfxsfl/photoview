import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import {
  SHARED_BY_ME_MEDIA_QUERY,
  SHARED_BY_ME_QUERY,
  SHARED_WITH_ME_MEDIA_QUERY,
  SHARED_WITH_ME_QUERY,
  SharedByMePage,
  SharedByMeRecipientPage,
  SharedWithMePage,
} from './SharedPage'
import {
  ALBUM_SHARED_WITH_QUERY,
  SHARE_TARGETS_QUERY,
} from '../../components/sidebar/SharedWith'

vi.mock('../../components/layout/Layout', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}))
vi.mock('../../components/photoGallery/photoGalleryMutations', () => ({
  useMarkFavoriteMutation: () => [vi.fn()],
}))

const julian = { __typename: 'User', id: '2', username: 'julian' }
const mama = { __typename: 'User', id: '3', username: 'mama' }
const family = { __typename: 'UserGroup', id: '1', name: 'Family' }

const galleryMedia = (id: string) => ({
  __typename: 'Media',
  id,
  type: 'Photo',
  blurhash: null,
  thumbnail: {
    __typename: 'MediaURL',
    url: `/api/photo/thumb_${id}.jpg`,
    width: 100,
    height: 100,
  },
  highRes: null,
  videoWeb: null,
  favorite: false,
})

const sharedWithMe: MockedResponse = {
  request: { query: SHARED_WITH_ME_QUERY },
  result: {
    data: {
      sharedWithMe: {
        __typename: 'SharedItems',
        albums: [
          {
            __typename: 'AlbumShare',
            id: '1',
            sharedBy: mama,
            album: {
              __typename: 'Album',
              id: '30',
              title: 'Garten',
              thumbnail: null,
            },
          },
        ],
        media: [{ __typename: 'MediaShare', id: '2', sharedBy: julian }],
      },
    },
  },
}

const sharedWithMeMedia = (
  variables: Record<string, unknown>,
  items: { id: string; sharedBy: typeof julian }[]
): MockedResponse => ({
  request: { query: SHARED_WITH_ME_MEDIA_QUERY, variables },
  result: {
    data: {
      sharedWithMeMedia: items.map(item => ({
        __typename: 'SharedMediaItem',
        sharedAt: '2024-01-10T12:00:00Z',
        sharedBy: item.sharedBy,
        media: galleryMedia(item.id),
      })),
    },
  },
})

const galleryImages = () =>
  screen.getByTestId('photo-gallery-wrapper').querySelectorAll('img')

describe('shared with me', () => {
  test('shows the shared folders and all shared photos, filtered by who shared them', async () => {
    const everyone = {
      sharedById: null,
      orderBy: 'DATE_SHOT',
      orderDirection: 'DESC',
    }

    render(
      <MemoryRouter>
        <MockedProvider
          mocks={[
            sharedWithMe,
            sharedWithMeMedia(everyone, [
              { id: '10', sharedBy: mama },
              { id: '11', sharedBy: julian },
            ]),
            sharedWithMeMedia({ ...everyone, sharedById: '2' }, [
              { id: '11', sharedBy: julian },
            ]),
            sharedWithMeMedia(
              { ...everyone, sharedById: '2', orderBy: 'DATE_SHARED' },
              [{ id: '11', sharedBy: julian }]
            ),
          ]}
        >
          <SharedWithMePage />
        </MockedProvider>
      </MemoryRouter>
    )

    expect(await screen.findByText('Garten')).toBeInTheDocument()
    await waitFor(() => expect(galleryImages()).toHaveLength(2))

    const filter = screen.getByLabelText('Shared by')
    expect(filter).toHaveTextContent('Everyone')
    expect(filter).toHaveTextContent('julian')
    expect(filter).toHaveTextContent('mama')

    fireEvent.change(filter, { target: { value: '2' } })
    await waitFor(() => expect(galleryImages()).toHaveLength(1))
    // mama's folder is hidden while only julian's shares are shown
    expect(screen.queryByText('Garten')).toBeNull()

    fireEvent.change(screen.getByLabelText('Sort by'), {
      target: { value: 'DATE_SHARED' },
    })
    await waitFor(() => expect(galleryImages()).toHaveLength(1))
  })

  test('says when nothing was shared', async () => {
    render(
      <MemoryRouter>
        <MockedProvider
          mocks={[
            {
              request: { query: SHARED_WITH_ME_QUERY },
              result: {
                data: {
                  sharedWithMe: {
                    __typename: 'SharedItems',
                    albums: [],
                    media: [],
                  },
                },
              },
            },
          ]}
        >
          <SharedWithMePage />
        </MockedProvider>
      </MemoryRouter>
    )

    expect(
      await screen.findByText('Nothing has been shared with you yet')
    ).toBeInTheDocument()
  })
})

const sharedByMe: MockedResponse = {
  request: { query: SHARED_BY_ME_QUERY },
  result: {
    data: {
      sharedByMe: {
        __typename: 'SharedItems',
        albums: [
          {
            __typename: 'AlbumShare',
            id: '20',
            group: family,
            user: null,
            album: { __typename: 'Album', id: '30', title: 'Urlaub 2024' },
          },
        ],
        media: [
          {
            __typename: 'MediaShare',
            id: '21',
            group: null,
            user: mama,
            media: { __typename: 'Media', id: '40', title: 'rose.jpg' },
          },
        ],
      },
    },
  },
}

describe('shared by me', () => {
  test('has a folder for each group and user', async () => {
    render(
      <MemoryRouter>
        <MockedProvider mocks={[sharedByMe]}>
          <SharedByMePage />
        </MockedProvider>
      </MemoryRouter>
    )

    expect((await screen.findByText('Family →')).closest('a')).toHaveAttribute(
      'href',
      '/shared-by-me/group/1'
    )
    expect(screen.getByText('mama →').closest('a')).toHaveAttribute(
      'href',
      '/shared-by-me/user/3'
    )
  })

  test('lists what was shared with a recipient and its photos', async () => {
    render(
      <MemoryRouter initialEntries={['/shared-by-me/group/1']}>
        <MockedProvider
          mocks={[
            sharedByMe,
            {
              request: {
                query: ALBUM_SHARED_WITH_QUERY,
                variables: { id: '30' },
              },
              result: {
                data: {
                  album: {
                    __typename: 'Album',
                    id: '30',
                    canShare: true,
                    sharedWith: [
                      {
                        __typename: 'AlbumShare',
                        id: '20',
                        group: family,
                        user: null,
                      },
                      {
                        __typename: 'AlbumShare',
                        id: '22',
                        group: null,
                        user: mama,
                      },
                    ],
                  },
                },
              },
            },
            {
              request: { query: SHARE_TARGETS_QUERY },
              result: {
                data: {
                  shareTargets: {
                    __typename: 'ShareTargets',
                    groups: [family],
                    users: [mama, julian],
                  },
                },
              },
            },
            {
              request: {
                query: SHARED_BY_ME_MEDIA_QUERY,
                variables: {
                  groupId: '1',
                  userId: null,
                  orderBy: 'DATE_SHOT',
                  orderDirection: 'DESC',
                },
              },
              result: {
                data: {
                  sharedByMeMedia: [
                    {
                      __typename: 'SharedMediaItem',
                      sharedAt: '2024-01-10T12:00:00Z',
                      media: galleryMedia('50'),
                    },
                  ],
                },
              },
            },
          ]}
        >
          <Routes>
            <Route
              path="/shared-by-me/:kind/:id"
              element={<SharedByMeRecipientPage />}
            />
          </Routes>
        </MockedProvider>
      </MemoryRouter>
    )

    expect(
      await screen.findByRole('heading', { name: 'Family →' })
    ).toBeInTheDocument()
    expect(screen.getByText('Urlaub 2024')).toBeInTheDocument()
    // the photo shared with mama belongs to another recipient
    expect(screen.queryByText('rose.jpg')).toBeNull()
    // every recipient of the folder can be removed, more can be added
    expect(
      await screen.findByRole('button', {
        name: 'Stop sharing: Family (group)',
      })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Stop sharing: mama' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Stop sharing with all' })
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'julian' })).toBeInTheDocument()
    )
    await waitFor(() => expect(galleryImages()).toHaveLength(1))
  })
})
