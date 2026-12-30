/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: recentTags
// ====================================================

export interface recentTags_recentTags_sharedWith {
  __typename: 'UserGroup'
  id: string
  name: string
}

export interface recentTags_recentTags {
  __typename: 'TagInfo'
  name: string
  /**
   * How many photos the user sees have it
   */
  count: number
  /**
   * The user gave it
   */
  own: boolean
  /**
   * Read from the keywords in files
   */
  fromFile: boolean
  /**
   * The user may share it with their groups tag by tag: their own, unless they are an admin
   */
  canShare: boolean
  /**
   * The user may delete it: their own, and for admins the one read from the files
   */
  canDelete: boolean
  /**
   * The other users whose tag it is
   */
  sharedBy: string[]
  /**
   * The groups that see the user's tag; for an admin all of their groups
   */
  sharedWith: recentTags_recentTags_sharedWith[]
}

export interface recentTags {
  /**
   * The tags given last, the user's own first
   */
  recentTags: recentTags_recentTags[]
}

export interface recentTagsVariables {
  limit?: number | null
}
