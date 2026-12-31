/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: myTags
// ====================================================

export interface myTags_myTags_sharedWith {
  __typename: 'UserGroup'
  id: string
  name: string
}

export interface myTags_myTags_sharedWithUsers {
  __typename: 'User'
  id: string
  username: string
}

export interface myTags_myTags {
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
   * The user may delete or rename it: their own, and for admins the one read from the files
   */
  canDelete: boolean
  /**
   * The other users whose tag it is
   */
  sharedBy: string[]
  /**
   * The groups that see the tag: for the user's own those they shared it with (an admin's all of their groups), for those of others the groups it reaches the user through
   */
  sharedWith: myTags_myTags_sharedWith[]
  /**
   * The users it is shared with on their own; for the tag of others the user, when it was shared with them
   */
  sharedWithUsers: myTags_myTags_sharedWithUsers[]
}

export interface myTags {
  /**
   * All tags the user sees, A to Z
   */
  myTags: myTags_myTags[]
}
