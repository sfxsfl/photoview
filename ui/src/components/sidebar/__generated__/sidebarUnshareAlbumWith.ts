/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: sidebarUnshareAlbumWith
// ====================================================

export interface sidebarUnshareAlbumWith_unshareAlbumWith {
  __typename: "AlbumShare";
  id: string;
}

export interface sidebarUnshareAlbumWith {
  /**
   * Stop sharing an album with the group or user of the share
   */
  unshareAlbumWith: sidebarUnshareAlbumWith_unshareAlbumWith;
}

export interface sidebarUnshareAlbumWithVariables {
  shareId: string;
}
