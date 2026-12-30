/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: mediaTags
// ====================================================

export interface mediaTags_media_tagInfos {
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

export interface mediaTags_media {
  __typename: 'Media'
  id: string
  /**
   * The tags the user sees on the media, like 'Griechenland' or 'Konfirmation', sorted
   */
  tags: string[]
  /**
   * The tags the user sees on the media, with whether they may take them away
   */
  tagInfos: mediaTags_media_tagInfos[]
  /**
   * Whether the user may give the media tags: everybody signed in who sees it
   */
  canEditTags: boolean
}

export interface mediaTags {
  /**
   * Get media by id, user must own the media or be admin.
   * If valid tokenCredentials are provided, the media may be retrived without further authentication
   */
  media: mediaTags_media
}

export interface mediaTagsVariables {
  id: string
}
