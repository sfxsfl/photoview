/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: addMediaTags
// ====================================================

export interface addMediaTags_addMediaTags_tagInfos {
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

export interface addMediaTags_addMediaTags {
  __typename: 'Media'
  id: string
  /**
   * The tags the user sees on the media, like 'Griechenland' or 'Konfirmation', sorted
   */
  tags: string[]
  /**
   * The tags the user sees on the media, with whether they may take them away
   */
  tagInfos: addMediaTags_addMediaTags_tagInfos[]
}

export interface addMediaTags {
  /**
   * Give the user's tags to all of the media. Nothing changes if the user does not see one of them.
   */
  addMediaTags: addMediaTags_addMediaTags[]
}

export interface addMediaTagsVariables {
  mediaIds: string[]
  tags: string[]
}
