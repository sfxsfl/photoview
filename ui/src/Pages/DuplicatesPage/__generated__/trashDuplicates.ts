/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: trashDuplicates
// ====================================================

export interface trashDuplicates_trashDuplicates_album {
  __typename: 'Album'
  id: string
}

export interface trashDuplicates_trashDuplicates {
  __typename: 'Media'
  id: string
  /**
   * Whether the media is in the trash. Trashed media stays on disk but is hidden from the gallery
   */
  trashed: boolean
  /**
   * The album that holds the media
   */
  album: trashDuplicates_trashDuplicates_album
}

export interface trashDuplicates {
  /**
   * Keep the given media and move every other file with the same content that
   * the user can see into the trash. Nothing is deleted from disk. Fails without
   * trashing anything if the user doesn't own one of the copies.
   */
  trashDuplicates: trashDuplicates_trashDuplicates[]
}

export interface trashDuplicatesVariables {
  keepMediaId: string
}
