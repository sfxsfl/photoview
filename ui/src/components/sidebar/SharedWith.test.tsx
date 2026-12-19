import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import {
  ALBUM_SHARED_WITH_QUERY,
  SHARE_ALBUM_WITH_MUTATION,
  SHARE_TARGETS_QUERY,
  SidebarAlbumSharedWith,
  UNSHARE_ALBUM_WITH_MUTATION,
} from './SharedWith'

type Share = {
  id: string
  group?: { id: string; name: string }
  user?: { id: string; username: string }
}

const albumQuery = (canShare: boolean, shares: Share[]): MockedResponse => ({
  request: { query: ALBUM_SHARED_WITH_QUERY, variables: { id: '5' } },
  result: {
    data: {
      album: {
        __typename: 'Album',
        id: '5',
        canShare,
        sharedWith: shares.map(share => ({
          __typename: 'AlbumShare',
          id: share.id,
          group: share.group
            ? { __typename: 'UserGroup', ...share.group }
            : null,
          user: share.user ? { __typename: 'User', ...share.user } : null,
        })),
      },
    },
  },
})

const targetsQuery: MockedResponse = {
  request: { query: SHARE_TARGETS_QUERY },
  result: {
    data: {
      shareTargets: {
        __typename: 'ShareTargets',
        groups: [{ __typename: 'UserGroup', id: '1', name: 'Family' }],
        users: [{ __typename: 'User', id: '3', username: 'mama' }],
      },
    },
  },
}

const family = { id: '1', name: 'Family' }

test('is hidden for users who may not share the album', async () => {
  render(
    <MockedProvider mocks={[albumQuery(false, []), targetsQuery]}>
      <SidebarAlbumSharedWith id="5" />
    </MockedProvider>
  )

  await new Promise(resolve => setTimeout(resolve, 0))
  expect(screen.queryByText('Shared with')).toBeNull()
})

test('shares the album with a group', async () => {
  const mocks: MockedResponse[] = [
    albumQuery(true, []),
    targetsQuery,
    {
      request: {
        query: SHARE_ALBUM_WITH_MUTATION,
        variables: { albumId: '5', groupId: '1' },
      },
      result: {
        data: { shareAlbumWith: { __typename: 'AlbumShare', id: '9' } },
      },
    },
    albumQuery(true, [{ id: '9', group: family }]),
  ]

  render(
    <MockedProvider mocks={mocks}>
      <SidebarAlbumSharedWith id="5" />
    </MockedProvider>
  )

  expect(
    await screen.findByText('Not shared with anyone yet')
  ).toBeInTheDocument()

  const add = await screen.findByLabelText('Share with group or user')
  await screen.findByText('Family (group)')
  expect(add).toHaveTextContent('mama')

  fireEvent.change(add, { target: { value: 'group:1' } })

  expect(await screen.findByTitle('Stop sharing')).toBeInTheDocument()
  expect(screen.getByText('Family (group)')).toBeInTheDocument()
  // a group that already has the album is not offered again
  expect(
    screen.getByLabelText('Share with group or user')
  ).not.toHaveTextContent('Family')
})

test('stops sharing', async () => {
  const mocks: MockedResponse[] = [
    albumQuery(true, [{ id: '9', group: family }]),
    targetsQuery,
    {
      request: {
        query: UNSHARE_ALBUM_WITH_MUTATION,
        variables: { shareId: '9' },
      },
      result: {
        data: { unshareAlbumWith: { __typename: 'AlbumShare', id: '9' } },
      },
    },
    albumQuery(true, []),
  ]

  render(
    <MockedProvider mocks={mocks}>
      <SidebarAlbumSharedWith id="5" />
    </MockedProvider>
  )

  fireEvent.click(await screen.findByTitle('Stop sharing'))

  expect(
    await screen.findByText('Not shared with anyone yet')
  ).toBeInTheDocument()
})

test('inline, stops sharing with everyone after confirmation', async () => {
  const mama = { id: '3', username: 'mama' }
  const unshare = (shareId: string): MockedResponse => ({
    request: { query: UNSHARE_ALBUM_WITH_MUTATION, variables: { shareId } },
    result: {
      data: { unshareAlbumWith: { __typename: 'AlbumShare', id: shareId } },
    },
  })
  const mocks: MockedResponse[] = [
    albumQuery(true, [
      { id: '9', group: family },
      { id: '10', user: mama },
    ]),
    targetsQuery,
    unshare('9'),
    unshare('10'),
    albumQuery(true, []),
    albumQuery(true, []),
  ]
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)

  render(
    <MockedProvider mocks={mocks}>
      <SidebarAlbumSharedWith id="5" inline />
    </MockedProvider>
  )

  expect(
    await screen.findByRole('button', { name: 'Stop sharing: mama' })
  ).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Stop sharing with all' }))

  expect(confirm).toHaveBeenCalled()
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Stop sharing: mama' })
    ).toBeNull()
  )
  confirm.mockRestore()
})
