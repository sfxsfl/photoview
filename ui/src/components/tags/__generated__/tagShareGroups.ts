/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: tagShareGroups
// ====================================================

export interface tagShareGroups_tagShareGroups_group {
  __typename: 'UserGroup'
  id: string
  name: string
}

export interface tagShareGroups_tagShareGroups {
  __typename: 'TagGroupShare'
  group: tagShareGroups_tagShareGroups_group
  /**
   * The group sees the tag
   */
  tagShared: boolean
  /**
   * The group sees it anyway, as the tag of an admin in it
   */
  tagSharedAlways: boolean
  /**
   * The group also sees the photos with the tag
   */
  photosShared: boolean
  /**
   * How many photos have the tag
   */
  photos: number
  /**
   * How many of them the group sees now
   */
  visiblePhotos: number
  /**
   * How many of them the group sees in addition with the photos shared
   */
  addablePhotos: number
  /**
   * How many of them stay hidden from the group, in folders of other users
   */
  hiddenPhotos: number
}

export interface tagShareGroups {
  /**
   * How the user's tag is shared with each of their groups, and how many of its photos each sees
   */
  tagShareGroups: tagShareGroups_tagShareGroups[]
}

export interface tagShareGroupsVariables {
  tag: string
}
