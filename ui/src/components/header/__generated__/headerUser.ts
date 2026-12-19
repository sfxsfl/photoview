/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: headerUser
// ====================================================

export interface headerUser_myUser {
  __typename: "User";
  id: string;
  username: string;
}

export interface headerUser_uploadFolders_album {
  __typename: "Album";
  id: string;
}

export interface headerUser_uploadFolders {
  __typename: "UploadFolder";
  album: headerUser_uploadFolders_album;
}

export interface headerUser {
  /**
   * Information about the currently logged in user
   */
  myUser: headerUser_myUser;
  /**
   * Folders the current user may upload into: their own folders, every folder for admins
   */
  uploadFolders: headerUser_uploadFolders[];
}
