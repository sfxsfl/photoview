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
import {
  MY_TAG_SHARES_QUERY,
  SHARE_TAG_MUTATION,
} from '../../components/tags/tagQueries'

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
            album: {
              __typename: 'Album',
              id: '30',
              title: 'Urlaub 2024',
              thumbnail: null,
            },
          },
        ],
        media: [
          {
            __typename: 'MediaShare',
            id: '21',
            group: null,
            user: mama,
            media: {
              __typename: 'Media',
              id: '40',
              title: 'rose.jpg',
              thumbnail: { __typename: 'MediaURL', url: '/api/photo/rose.jpg' },
            },
          },
        ],
      },
    },
  },
}

const tagShare = (
  id: string,
  who: { group: typeof family } | { user: typeof julian },
  visiblePhotos: number
) => ({
  __typename: 'TagShare',
  id,
  tag: 'Greece - 2026',
  group: null,
  user: null,
  ...who,
  photos: 25,
  visiblePhotos,
  thumbnail: {
    __typename: 'Media',
    id: '60',
    thumbnail: { __typename: 'MediaURL', url: '/api/photo/greece.jpg' },
  },
})

const myTagShares = (
  shares: ReturnType<typeof tagShare>[]
): MockedResponse => ({
  request: { query: MY_TAG_SHARES_QUERY },
  result: { data: { myTagShares: shares } },
})

const noTagShares = myTagShares([])

describe('shared by me', () => {
  test('has a folder for each group and user', async () => {
    render(
      <MemoryRouter>
        <MockedProvider mocks={[sharedByMe, noTagShares]}>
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
            noTagShares,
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

  test('a shared tag is one entry, with its picture and recipients, to stop sharing', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const unshared = vi.fn(() => ({
      data: {
        shareTag: {
          __typename: 'TagInfo',
          name: 'Greece - 2026',
          count: 25,
          own: true,
          fromFile: false,
          canShare: true,
          canDelete: true,
          sharedBy: [],
          sharedWith: [],
          sharedWithUsers: [],
        },
      },
    }))
    const unshareMock = (variables: object) => ({
      request: {
        query: SHARE_TAG_MUTATION,
        variables: { tag: 'Greece - 2026', shared: false, ...variables },
      },
      result: unshared,
    })
    render(
      <MemoryRouter>
        <MockedProvider
          mocks={[
            sharedByMe,
            myTagShares([
              tagShare('1', { group: family }, 22),
              tagShare('2', { user: julian }, 25),
            ]),
            unshareMock({ userGroupId: '1', userId: null }),
            unshareMock({ userGroupId: null, userId: '2' }),
          ]}
        >
          <SharedByMePage />
        </MockedProvider>
      </MemoryRouter>
    )

    // julian only gets the tag: still a folder of what he got
    expect((await screen.findByText('julian →')).closest('a')).toHaveAttribute(
      'href',
      '/shared-by-me/user/2'
    )
    const tag = await screen.findByRole('link', { name: 'Greece - 2026' })
    const row = tag.closest('tr') as HTMLElement
    expect(row).toHaveTextContent('Tag')
    expect(row).toHaveTextContent('Family (sees 22 of 25 photos)')
    expect(row).toHaveTextContent('julian (sees 25 of 25 photos)')
    expect(row.querySelector('img')).toHaveAttribute(
      'src',
      '/api/photo/greece.jpg'
    )

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Stop sharing Greece - 2026 with all',
      })
    )
    expect(confirm).toHaveBeenCalled()
    await waitFor(() => expect(unshared).toHaveBeenCalledTimes(2))
    confirm.mockRestore()
  })
})
