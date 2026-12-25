/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: moveTargetFolders
// ====================================================

export interface moveTargetFolders_uploadFolders_album {
  __typename: "Album";
  id: string;
}

export interface moveTargetFolders_uploadFolders {
  __typename: "UploadFolder";
  /**
   * Readable path of the folder, starting with its top-level folder, e.g. 'Bilder - Julian/Urlaub'
   */
  label: string;
  album: moveTargetFolders_uploadFolders_album;
}

export interface moveTargetFolders {
  /**
   * Folders the current user may upload into: their own folders, every folder for admins
   */
  uploadFolders: moveTargetFolders_uploadFolders[];
}
