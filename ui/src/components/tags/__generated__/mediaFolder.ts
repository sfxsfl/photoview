/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: mediaFolder
// ====================================================

export interface mediaFolder_media {
  __typename: 'Media'
  id: string
  /**
   * The album of the folder holding the media, if the user may open it; null
   * for media shared on their own, whose folder the user may not see
   */
  folderAlbumId: string | null
}

export interface mediaFolder {
  /**
   * Get media by id, user must own the media or be admin.
   * If valid tokenCredentials are provided, the media may be retrived without further authentication
   */
  media: mediaFolder_media
}

export interface mediaFolderVariables {
  id: string
}
