/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: removeMediaTag
// ====================================================

export interface removeMediaTag_removeMediaTag_tagInfos {
  __typename: 'MediaTagInfo'
  name: string
  /**
   * The user gave it
   */
  own: boolean
  /**
   * Read from the keywords in the file
   */
  fromFile: boolean
  /**
   * The user may take it away: their own, and for admins those read from the file
   */
  canRemove: boolean
}

export interface removeMediaTag_removeMediaTag {
  __typename: 'Media'
  id: string
  /**
   * The tags the user sees on the media, like 'Griechenland' or 'Konfirmation', sorted
   */
  tags: string[]
  /**
   * The tags the user sees on the media, with whether they may take them away
   */
  tagInfos: removeMediaTag_removeMediaTag_tagInfos[]
}

export interface removeMediaTag {
  /**
   * Take the user's tag from all of the media; admins also the tag read from the files. Tags of others stay.
   */
  removeMediaTag: removeMediaTag_removeMediaTag[]
}

export interface removeMediaTagVariables {
  mediaIds: string[]
  tag: string
}
