/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: myTagShares
// ====================================================

export interface myTagShares_myTagShares_group {
  __typename: 'UserGroup'
  id: string
  name: string
}

export interface myTagShares_myTagShares_user {
  __typename: 'User'
  id: string
  username: string
}

export interface myTagShares_myTagShares_thumbnail_thumbnail {
  __typename: 'MediaURL'
  /**
   * URL for previewing the image
   */
  url: string
}

export interface myTagShares_myTagShares_thumbnail {
  __typename: 'Media'
  id: string
  /**
   * URL to display the media in a smaller resolution
   */
  thumbnail: myTagShares_myTagShares_thumbnail_thumbnail | null
}

export interface myTagShares_myTagShares {
  __typename: 'TagShare'
  id: string
  tag: string
  /**
   * The group it is shared with, if it is a group
   */
  group: myTagShares_myTagShares_group | null
  /**
   * The user it is shared with, if it is a single user
   */
  user: myTagShares_myTagShares_user | null
  /**
   * How many photos have the tag
   */
  photos: number
  /**
   * How many of them they see, through the tag or otherwise
   */
  visiblePhotos: number
  /**
   * A photo with the tag
   */
  thumbnail: myTagShares_myTagShares_thumbnail | null
}

export interface myTagShares {
  /**
   * The user's tags shared with groups and users
   */
  myTagShares: myTagShares_myTagShares[]
}
