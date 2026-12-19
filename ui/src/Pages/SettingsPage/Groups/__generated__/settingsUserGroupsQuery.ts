/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: settingsUserGroupsQuery
// ====================================================

export interface settingsUserGroupsQuery_userGroups_members {
  __typename: 'User'
  id: string
  username: string
}

export interface settingsUserGroupsQuery_userGroups_rootAlbums {
  __typename: 'Album'
  id: string
  /**
   * The path on the filesystem of the server, where this album is located
   */
  filePath: string
}

export interface settingsUserGroupsQuery_userGroups {
  __typename: 'UserGroup'
  id: string
  name: string
  /**
   * Users in the group
   */
  members: settingsUserGroupsQuery_userGroups_members[]
  /**
   * Top level albums the group can see
   */
  rootAlbums: settingsUserGroupsQuery_userGroups_rootAlbums[]
}

export interface settingsUserGroupsQuery_user {
  __typename: 'User'
  id: string
  username: string
}

export interface settingsUserGroupsQuery {
  /**
   * List of all user groups, must be admin to call
   */
  userGroups: settingsUserGroupsQuery_userGroups[]
  /**
   * List of registered users, must be admin to call
   */
  user: settingsUserGroupsQuery_user[]
}
