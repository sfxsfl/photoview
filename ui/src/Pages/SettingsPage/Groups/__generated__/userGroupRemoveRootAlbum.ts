/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: userGroupRemoveRootAlbum
// ====================================================

export interface userGroupRemoveRootAlbum_userGroupRemoveRootAlbum {
  __typename: 'UserGroup'
  id: string
}

export interface userGroupRemoveRootAlbum {
  /**
   * Take an album and its sub-albums away from the group. No files or albums are deleted.
   */
  userGroupRemoveRootAlbum: userGroupRemoveRootAlbum_userGroupRemoveRootAlbum
}

export interface userGroupRemoveRootAlbumVariables {
  groupId: string
  albumId: string
}
