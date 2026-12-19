/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: sidebarShareAlbumWith
// ====================================================

export interface sidebarShareAlbumWith_shareAlbumWith {
  __typename: "AlbumShare";
  id: string;
}

export interface sidebarShareAlbumWith {
  /**
   * Share an album and its sub-albums with a group or a user. Give either groupId or userId.
   */
  shareAlbumWith: sidebarShareAlbumWith_shareAlbumWith;
}

export interface sidebarShareAlbumWithVariables {
  albumId: string;
  groupId?: string | null;
  userId?: string | null;
}
