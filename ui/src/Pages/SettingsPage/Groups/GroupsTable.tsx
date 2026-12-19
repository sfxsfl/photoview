import React, { useState } from 'react'
import { gql, useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import {
  Table,
  TableHeader,
  TableHeaderCell,
  TableRow,
  TableBody,
  TableFooter,
  TableCell,
  TableScrollWrapper,
} from '../../../primitives/Table'
import { Button, ButtonGroup, TextField } from '../../../primitives/form/Input'
import Dropdown from '../../../primitives/form/Dropdown'
import Loader from '../../../primitives/Loader'
import { SectionTitle } from '../SettingsPage'
import {
  settingsUserGroupsQuery,
  settingsUserGroupsQuery_userGroups,
  settingsUserGroupsQuery_user,
} from './__generated__/settingsUserGroupsQuery'

export const USER_GROUPS_QUERY = gql`
  query settingsUserGroupsQuery {
    userGroups {
      id
      name
      members {
        id
        username
      }
      rootAlbums {
        id
        filePath
      }
    }
    user {
      id
      username
    }
  }
`

export const CREATE_USER_GROUP_MUTATION = gql`
  mutation createUserGroup($name: String!) {
    createUserGroup(name: $name) {
      id
    }
  }
`

export const RENAME_USER_GROUP_MUTATION = gql`
  mutation renameUserGroup($id: ID!, $name: String!) {
    renameUserGroup(id: $id, name: $name) {
      id
      name
    }
  }
`

export const DELETE_USER_GROUP_MUTATION = gql`
  mutation deleteUserGroup($id: ID!) {
    deleteUserGroup(id: $id) {
      id
    }
  }
`

export const USER_GROUP_ADD_MEMBER_MUTATION = gql`
  mutation userGroupAddMember($groupId: ID!, $userId: ID!) {
    userGroupAddMember(groupId: $groupId, userId: $userId) {
      id
    }
  }
`

export const USER_GROUP_REMOVE_MEMBER_MUTATION = gql`
  mutation userGroupRemoveMember($groupId: ID!, $userId: ID!) {
    userGroupRemoveMember(groupId: $groupId, userId: $userId) {
      id
    }
  }
`

export const USER_GROUP_ADD_ROOT_PATH_MUTATION = gql`
  mutation userGroupAddRootPath($groupId: ID!, $rootPath: String!) {
    userGroupAddRootPath(groupId: $groupId, rootPath: $rootPath) {
      id
    }
  }
`

export const USER_GROUP_REMOVE_ROOT_ALBUM_MUTATION = gql`
  mutation userGroupRemoveRootAlbum($groupId: ID!, $albumId: ID!) {
    userGroupRemoveRootAlbum(groupId: $groupId, albumId: $albumId) {
      id
    }
  }
`

// Every change re-reads the groups, and reports failures to the table
const useGroupMutation = (
  mutation: ReturnType<typeof gql>,
  onError: (message: string) => void
) =>
  useMutation(mutation, {
    refetchQueries: [{ query: USER_GROUPS_QUERY }],
    awaitRefetchQueries: true,
    onError: error => onError(error.message),
  })

type GroupRowProps = {
  group: settingsUserGroupsQuery_userGroups
  users: settingsUserGroupsQuery_user[]
  onError(message: string): void
}

const GroupName = ({ group, onError }: Omit<GroupRowProps, 'users'>) => {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(group.name)
  const [renameGroup, { loading }] = useGroupMutation(
    RENAME_USER_GROUP_MUTATION,
    onError
  )

  if (!editing) {
    return (
      <div className="flex items-center gap-2">
        <span className="font-semibold">{group.name}</span>
        <Button
          className="px-2"
          title={t('settings.groups.rename', 'Rename group')}
          onClick={() => {
            setName(group.name)
            setEditing(true)
          }}
        >
          ✎
        </Button>
      </div>
    )
  }

  return (
    <form
      className="flex gap-1"
      onSubmit={e => {
        e.preventDefault()
        renameGroup({ variables: { id: group.id, name } }).then(result => {
          if (!result.errors) setEditing(false)
        })
      }}
    >
      <TextField
        aria-label={t('settings.groups.name', 'Group name')}
        value={name}
        disabled={loading}
        onChange={e => setName(e.target.value)}
      />
      <ButtonGroup>
        <Button type="submit" variant="positive" disabled={loading}>
          {t('general.action.save', 'Save')}
        </Button>
        <Button type="button" onClick={() => setEditing(false)}>
          {t('general.action.cancel', 'Cancel')}
        </Button>
      </ButtonGroup>
    </form>
  )
}

const GroupMembers = ({ group, users, onError }: GroupRowProps) => {
  const { t } = useTranslation()
  const [addMember, { loading: adding }] = useGroupMutation(
    USER_GROUP_ADD_MEMBER_MUTATION,
    onError
  )
  const [removeMember, { loading: removing }] = useGroupMutation(
    USER_GROUP_REMOVE_MEMBER_MUTATION,
    onError
  )

  const memberIDs = new Set(group.members.map(member => member.id))
  const candidates = users.filter(user => !memberIDs.has(user.id))

  return (
    <ul>
      {group.members.map(member => (
        <li key={member.id} className="flex justify-between gap-2 mb-1">
          <span>{member.username}</span>
          <Button
            variant="negative"
            className="px-2"
            disabled={removing}
            title={t('settings.groups.remove_member', 'Remove from group')}
            onClick={() =>
              removeMember({
                variables: { groupId: group.id, userId: member.id },
              })
            }
          >
            ✕
          </Button>
        </li>
      ))}
      {candidates.length > 0 && (
        <li className="mt-2">
          <Dropdown
            aria-label={t('settings.groups.add_member', 'Add member')}
            disabled={adding}
            selected=""
            items={[
              {
                value: '',
                label: t('settings.groups.add_member', 'Add member') + '…',
              },
              ...candidates.map(user => ({
                value: user.id,
                label: user.username,
              })),
            ]}
            setSelected={userId => {
              if (userId === '') return
              addMember({ variables: { groupId: group.id, userId } })
            }}
          />
        </li>
      )}
    </ul>
  )
}

const GroupFolders = ({ group, onError }: Omit<GroupRowProps, 'users'>) => {
  const { t } = useTranslation()
  const [newPath, setNewPath] = useState('')
  const [addPath, { loading: adding }] = useGroupMutation(
    USER_GROUP_ADD_ROOT_PATH_MUTATION,
    onError
  )
  const [removeAlbum, { loading: removing }] = useGroupMutation(
    USER_GROUP_REMOVE_ROOT_ALBUM_MUTATION,
    onError
  )

  return (
    <ul>
      {group.rootAlbums.map(album => (
        <li key={album.id} className="flex justify-between gap-2 mb-1">
          <span className="break-all">{album.filePath}</span>
          <Button
            variant="negative"
            disabled={removing}
            onClick={() =>
              removeAlbum({
                variables: { groupId: group.id, albumId: album.id },
              })
            }
          >
            {t('general.action.remove', 'Remove')}
          </Button>
        </li>
      ))}
      <li>
        <form
          className="flex gap-1 mt-2"
          onSubmit={e => {
            e.preventDefault()
            if (newPath.trim() === '') return
            addPath({
              variables: { groupId: group.id, rootPath: newPath.trim() },
            }).then(result => {
              if (!result.errors) setNewPath('')
            })
          }}
        >
          <TextField
            aria-label={t('settings.groups.add_folder', 'Add folder')}
            placeholder="/photos/..."
            value={newPath}
            disabled={adding}
            onChange={e => setNewPath(e.target.value)}
          />
          <Button type="submit" variant="positive" disabled={adding}>
            {t('general.action.add', 'Add')}
          </Button>
        </form>
      </li>
    </ul>
  )
}

const GroupRow = ({ group, users, onError }: GroupRowProps) => {
  const { t } = useTranslation()
  const [deleteGroup, { loading }] = useGroupMutation(
    DELETE_USER_GROUP_MUTATION,
    onError
  )

  return (
    <TableRow>
      <TableCell className="align-top">
        <GroupName group={group} onError={onError} />
      </TableCell>
      <TableCell className="align-top">
        <GroupMembers group={group} users={users} onError={onError} />
      </TableCell>
      <TableCell className="align-top">
        <GroupFolders group={group} onError={onError} />
      </TableCell>
      <TableCell className="align-top">
        <Button
          variant="negative"
          disabled={loading}
          onClick={() => {
            if (
              !confirm(
                t(
                  'settings.groups.confirm_delete',
                  'Delete the group "{{name}}"? Its members lose access to the group\'s folders. No photos are deleted.',
                  { name: group.name }
                )
              )
            )
              return
            deleteGroup({ variables: { id: group.id } })
          }}
        >
          {t('general.action.delete', 'Delete')}
        </Button>
      </TableCell>
    </TableRow>
  )
}

const NewGroupRow = ({ onError }: { onError(message: string): void }) => {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [createGroup, { loading }] = useGroupMutation(
    CREATE_USER_GROUP_MUTATION,
    onError
  )

  return (
    <TableRow>
      <TableHeaderCell colSpan={4}>
        <form
          className="flex justify-end gap-1"
          onSubmit={e => {
            e.preventDefault()
            createGroup({ variables: { name } }).then(result => {
              if (!result.errors) setName('')
            })
          }}
        >
          <TextField
            aria-label={t('settings.groups.name', 'Group name')}
            placeholder={t('settings.groups.name', 'Group name')}
            value={name}
            disabled={loading}
            onChange={e => setName(e.target.value)}
          />
          <Button
            type="submit"
            variant="positive"
            background="white"
            disabled={loading || name.trim() === ''}
          >
            {t('settings.groups.new_group', 'New group')}
          </Button>
        </form>
      </TableHeaderCell>
    </TableRow>
  )
}

const GroupsTable = () => {
  const { t } = useTranslation()
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const { loading, error, data } =
    useQuery<settingsUserGroupsQuery>(USER_GROUPS_QUERY)

  if (error) {
    return <div>{`Groups table error: ${error.message}`}</div>
  }

  const users = data?.user ?? []

  return (
    <div>
      <SectionTitle>{t('settings.groups.title', 'Groups')}</SectionTitle>
      <p className="text-sm mb-4 max-w-3xl">
        {t(
          'settings.groups.description',
          "Members of a group can see the group's folders and all their subfolders. They can view the photos, but don't own them. A folder that hasn't been scanned yet is added to your own folders, so it appears after your next scan."
        )}
      </p>
      {errorMessage && (
        <div
          role="alert"
          className="mb-4 flex justify-between gap-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-red-700 max-w-6xl dark:bg-red-900 dark:text-red-100"
        >
          <span>{errorMessage}</span>
          <button
            aria-label={t('general.action.close', 'Close')}
            onClick={() => setErrorMessage(null)}
          >
            ✕
          </button>
        </div>
      )}
      <Loader active={loading} />
      <TableScrollWrapper>
        <Table className="w-full max-w-6xl">
          <TableHeader>
            <TableRow>
              <TableHeaderCell>
                {t('settings.groups.column_names.name', 'Group')}
              </TableHeaderCell>
              <TableHeaderCell>
                {t('settings.groups.column_names.members', 'Members')}
              </TableHeaderCell>
              <TableHeaderCell>
                {t('settings.groups.column_names.folders', 'Folders')}
              </TableHeaderCell>
              <TableHeaderCell className="w-0 whitespace-nowrap">
                {t('settings.users.table.column_names.action', 'Action')}
              </TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.userGroups.map(group => (
              <GroupRow
                key={group.id}
                group={group}
                users={users}
                onError={setErrorMessage}
              />
            ))}
          </TableBody>
          <TableFooter>
            <NewGroupRow onError={setErrorMessage} />
          </TableFooter>
        </Table>
      </TableScrollWrapper>
    </div>
  )
}

export default GroupsTable
