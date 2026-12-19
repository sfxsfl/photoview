import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MockedProvider, MockedResponse } from '@apollo/client/testing'
import GroupsTable, {
  CREATE_USER_GROUP_MUTATION,
  USER_GROUPS_QUERY,
  USER_GROUP_ADD_MEMBER_MUTATION,
  USER_GROUP_ADD_ROOT_PATH_MUTATION,
} from './GroupsTable'

const groupsResult = (
  members: { id: string; username: string }[],
  folders: { id: string; filePath: string }[]
) => ({
  data: {
    userGroups: [
      {
        __typename: 'UserGroup',
        id: '1',
        name: 'Family',
        members: members.map(m => ({ __typename: 'User', ...m })),
        rootAlbums: folders.map(f => ({ __typename: 'Album', ...f })),
      },
    ],
    user: [
      { __typename: 'User', id: '10', username: 'admin' },
      { __typename: 'User', id: '11', username: 'julian' },
    ],
  },
})

const groupsQuery = (result: ReturnType<typeof groupsResult>) => ({
  request: { query: USER_GROUPS_QUERY },
  result,
})

test('lists groups with their members and folders', async () => {
  render(
    <MockedProvider
      mocks={[
        groupsQuery(
          groupsResult(
            [{ id: '10', username: 'admin' }],
            [{ id: '5', filePath: '/photos/family' }]
          )
        ),
      ]}
    >
      <GroupsTable />
    </MockedProvider>
  )

  expect(await screen.findByText('Family')).toBeInTheDocument()
  expect(screen.getByText('/photos/family')).toBeInTheDocument()

  // Only users outside the group can be added
  const addMember = screen.getByLabelText('Add member')
  expect(addMember).toHaveTextContent('julian')
  expect(addMember).not.toHaveTextContent('admin')
})

test('adds a member and a folder', async () => {
  const mocks: MockedResponse[] = [
    groupsQuery(groupsResult([], [])),
    {
      request: {
        query: USER_GROUP_ADD_MEMBER_MUTATION,
        variables: { groupId: '1', userId: '11' },
      },
      result: {
        data: { userGroupAddMember: { __typename: 'UserGroup', id: '1' } },
      },
    },
    groupsQuery(groupsResult([{ id: '11', username: 'julian' }], [])),
    {
      request: {
        query: USER_GROUP_ADD_ROOT_PATH_MUTATION,
        variables: { groupId: '1', rootPath: '/photos/family' },
      },
      result: {
        data: { userGroupAddRootPath: { __typename: 'UserGroup', id: '1' } },
      },
    },
    groupsQuery(
      groupsResult(
        [{ id: '11', username: 'julian' }],
        [{ id: '5', filePath: '/photos/family' }]
      )
    ),
  ]

  render(
    <MockedProvider mocks={mocks}>
      <GroupsTable />
    </MockedProvider>
  )

  fireEvent.change(await screen.findByLabelText('Add member'), {
    target: { value: '11' },
  })
  // julian is listed as a member, with a button to remove him again
  expect(await screen.findByTitle('Remove from group')).toBeInTheDocument()
  expect(screen.getByLabelText('Add member')).not.toHaveTextContent('julian')

  fireEvent.change(screen.getByLabelText('Add folder'), {
    target: { value: ' /photos/family ' },
  })
  fireEvent.click(screen.getByText('Add'))

  expect(await screen.findByText('/photos/family')).toBeInTheDocument()
  await waitFor(() =>
    expect(screen.getByLabelText('Add folder')).toHaveValue('')
  )
})

test('shows server errors', async () => {
  render(
    <MockedProvider
      mocks={[
        groupsQuery(groupsResult([], [])),
        {
          request: {
            query: CREATE_USER_GROUP_MUTATION,
            variables: { name: 'Family' },
          },
          result: {
            errors: [
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              { message: 'a group named "Family" already exists' } as any,
            ],
          },
        },
      ]}
    >
      <GroupsTable />
    </MockedProvider>
  )

  await screen.findByText('Family')
  fireEvent.change(screen.getByPlaceholderText('Group name'), {
    target: { value: 'Family' },
  })
  fireEvent.click(screen.getByText('New group'))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'a group named "Family" already exists'
  )
})
