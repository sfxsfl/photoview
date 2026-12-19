/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: userGroupAddRootPath
// ====================================================

export interface userGroupAddRootPath_userGroupAddRootPath {
  __typename: 'UserGroup'
  id: string
}

export interface userGroupAddRootPath {
  /**
   * Let the group see the album at the given path, including its sub-albums.
   * If no album exists at the path yet, it is created with the calling admin as
   * its owner, and appears with its photos after the admin's next scan.
   */
  userGroupAddRootPath: userGroupAddRootPath_userGroupAddRootPath
}

export interface userGroupAddRootPathVariables {
  groupId: string
  rootPath: string
}
