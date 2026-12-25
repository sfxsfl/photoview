/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: removeMediaTag
// ====================================================

export interface removeMediaTag_removeMediaTag {
  __typename: 'Media'
  id: string
  /**
   * The tags of the media, like 'Griechenland' or 'Konfirmation', sorted
   */
  tags: string[]
}

export interface removeMediaTag {
  removeMediaTag: removeMediaTag_removeMediaTag[]
}

export interface removeMediaTagVariables {
  mediaIds: string[]
  tag: string
}
