/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: mediaWithTag
// ====================================================

import { MediaType } from './../../../__generated__/globalTypes'

export interface mediaWithTag_mediaWithTag_thumbnail {
  __typename: 'MediaURL'
  url: string
  width: number
  height: number
}

export interface mediaWithTag_mediaWithTag_highRes {
  __typename: 'MediaURL'
  url: string
}

export interface mediaWithTag_mediaWithTag_videoWeb {
  __typename: 'MediaURL'
  url: string
}

export interface mediaWithTag_mediaWithTag {
  __typename: 'Media'
  id: string
  type: MediaType
  date: any
  blurhash: string | null
  thumbnail: mediaWithTag_mediaWithTag_thumbnail | null
  highRes: mediaWithTag_mediaWithTag_highRes | null
  videoWeb: mediaWithTag_mediaWithTag_videoWeb | null
  favorite: boolean
}

export interface mediaWithTag {
  /**
   * The photos and videos the user can see that have the tag, the newest first
   */
  mediaWithTag: mediaWithTag_mediaWithTag[]
}

export interface mediaWithTagVariables {
  tag: string
  limit: number
  offset: number
}
