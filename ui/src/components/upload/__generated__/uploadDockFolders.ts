/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: uploadDockFolders
// ====================================================

export interface uploadDockFolders_uploadFolders_album {
  __typename: "Album";
  id: string;
}

export interface uploadDockFolders_uploadFolders {
  __typename: "UploadFolder";
  album: uploadDockFolders_uploadFolders_album;
}

export interface uploadDockFolders {
  /**
   * Folders the current user may upload into: their own folders, every folder for admins
   */
  uploadFolders: uploadDockFolders_uploadFolders[];
}
