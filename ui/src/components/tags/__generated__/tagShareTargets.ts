/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: tagShareTargets
// ====================================================

export interface tagShareTargets_tagShareTargets_group {
  __typename: 'UserGroup'
  id: string
  name: string
}

export interface tagShareTargets_tagShareTargets_user {
  __typename: 'User'
  id: string
  username: string
}

export interface tagShareTargets_tagShareTargets {
  __typename: 'TagShareTarget'
  /**
   * The group, if it is a group
   */
  group: tagShareTargets_tagShareTargets_group | null
  /**
   * The user, if it is a single user
   */
  user: tagShareTargets_tagShareTargets_user | null
  /**
   * The tag, and with it its photos, is shared with them
   */
  shared: boolean
  /**
   * How many photos have the tag
   */
  photos: number
  /**
   * How many of them they see now
   */
  visiblePhotos: number
  /**
   * How many of them they see in addition when it is shared
   */
  addablePhotos: number
  /**
   * How many of them stay hidden from them, in folders of other users
   */
  hiddenPhotos: number
}

export interface tagShareTargets {
  /**
   * The groups and users the user's tag can be shared with, and how many of its photos each sees
   */
  tagShareTargets: tagShareTargets_tagShareTargets[]
}

export interface tagShareTargetsVariables {
  tag: string
}
