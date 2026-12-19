/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: albumCanUpload
// ====================================================

export interface albumCanUpload_album {
  __typename: "Album";
  id: string;
  /**
   * Whether the current user may upload files into this album's folder: admins anywhere, others in their own folders
   */
  canUpload: boolean;
}

export interface albumCanUpload {
  /**
   * Get album by id, user must own the album or be admin
   * If valid tokenCredentials are provided, the album may be retrived without further authentication
   */
  album: albumCanUpload_album;
}

export interface albumCanUploadVariables {
  id: string;
}
