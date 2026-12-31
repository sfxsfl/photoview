/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: shareTag
// ====================================================

export interface shareTag_shareTag_sharedWith {
  __typename: 'UserGroup'
  id: string
  name: string
}

export interface shareTag_shareTag {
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
  sharedWith: shareTag_shareTag_sharedWith[]
}

export interface shareTag {
  /**
   * Show the user's tag to the members of one of their groups, or stop doing so
   */
  shareTag: shareTag_shareTag
}

export interface shareTagVariables {
  tag: string
  userGroupId: string
  shared: boolean
  photos?: boolean | null
}
