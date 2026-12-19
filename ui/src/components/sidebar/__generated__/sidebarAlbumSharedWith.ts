/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: sidebarAlbumSharedWith
// ====================================================

export interface sidebarAlbumSharedWith_album_sharedWith_group {
  __typename: "UserGroup";
  id: string;
  name: string;
}

export interface sidebarAlbumSharedWith_album_sharedWith_user {
  __typename: "User";
  id: string;
  username: string;
}

export interface sidebarAlbumSharedWith_album_sharedWith {
  __typename: "AlbumShare";
  id: string;
  /**
   * The group the album is shared with, if it is shared with a group
   */
  group: sidebarAlbumSharedWith_album_sharedWith_group | null;
  /**
   * The user the album is shared with, if it is shared with a single user
   */
  user: sidebarAlbumSharedWith_album_sharedWith_user | null;
}

export interface sidebarAlbumSharedWith_album {
  __typename: "Album";
  id: string;
  /**
   * Whether the logged in user may share this album: its owners and admins
   */
  canShare: boolean;
  /**
   * Groups and users the album is shared with. Empty unless canShare is true
   */
  sharedWith: sidebarAlbumSharedWith_album_sharedWith[];
}

export interface sidebarAlbumSharedWith {
  /**
   * Get album by id, user must own the album or be admin
   * If valid tokenCredentials are provided, the album may be retrived without further authentication
   */
  album: sidebarAlbumSharedWith_album;
}

export interface sidebarAlbumSharedWithVariables {
  id: string;
}
