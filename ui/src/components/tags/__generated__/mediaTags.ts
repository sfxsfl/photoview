/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: mediaTags
// ====================================================

export interface mediaTags_media {
  __typename: 'Media'
  id: string
  /**
   * The tags of the media, like 'Griechenland' or 'Konfirmation', sorted
   */
  tags: string[]
  /**
   * Whether the user may add and remove tags: the owners of its folder and admins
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
