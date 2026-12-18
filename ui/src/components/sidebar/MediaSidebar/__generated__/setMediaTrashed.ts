/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: setMediaTrashed
// ====================================================

export interface setMediaTrashed_setMediaTrashed {
  __typename: 'Media'
  id: string
  /**
   * Whether the media is in the trash. Trashed media stays on disk but is hidden from the gallery
   */
  trashed: boolean
}

export interface setMediaTrashed {
  /**
   * Move a media to the trash, or restore it from the trash.
   * The file is never touched on disk, trashed media is only hidden from the gallery.
   */
  setMediaTrashed: setMediaTrashed_setMediaTrashed
}

export interface setMediaTrashedVariables {
  mediaId: string
  trashed: boolean
}
