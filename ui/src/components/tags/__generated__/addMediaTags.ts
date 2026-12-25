/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: addMediaTags
// ====================================================

export interface addMediaTags_addMediaTags {
  __typename: 'Media'
  id: string
  /**
   * The tags of the media, like 'Griechenland' or 'Konfirmation', sorted
   */
  tags: string[]
}

export interface addMediaTags {
  addMediaTags: addMediaTags_addMediaTags[]
}

export interface addMediaTagsVariables {
  mediaIds: string[]
  tags: string[]
}
