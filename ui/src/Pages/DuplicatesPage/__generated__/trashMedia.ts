/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: trashMedia
// ====================================================

export interface trashMedia_trashMedia_album {
  __typename: 'Album'
  id: string
}

export interface trashMedia_trashMedia {
  __typename: 'Media'
  id: string
  /**
   * Whether the media is in the trash. Trashed media stays on disk but is hidden from the gallery
   */
  trashed: boolean
  /**
   * The album that holds the media
   */
  album: trashMedia_trashMedia_album
}

export interface trashMedia {
  /**
   * Move the given media into the trash, e.g. the smaller versions of a photo
   * found by file name. Nothing is deleted from disk. Fails without trashing
   * anything if the user doesn't own one of them.
   */
  trashMedia: trashMedia_trashMedia[]
}

export interface trashMediaVariables {
  mediaIds: string[]
}
