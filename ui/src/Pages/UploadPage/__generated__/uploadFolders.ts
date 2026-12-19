/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: uploadFolders
// ====================================================

export interface uploadFolders_uploadFolders_album {
  __typename: "Album";
  id: string;
}

export interface uploadFolders_uploadFolders {
  __typename: "UploadFolder";
  /**
   * Readable path of the folder, starting with its top-level folder, e.g. 'Bilder - Julian/Urlaub'
   */
  label: string;
  album: uploadFolders_uploadFolders_album;
}

export interface uploadFolders {
  /**
   * Folders the current user may upload into: their own folders, every folder for admins
   */
  uploadFolders: uploadFolders_uploadFolders[];
}
