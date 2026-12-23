/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { MediaType } from './../../../__generated__/globalTypes'

// ====================================================
// GraphQL query operation: myTrashedMedia
// ====================================================

export interface myTrashedMedia_myTrashedMedia_thumbnail {
  __typename: 'MediaURL'
  /**
   * URL for previewing the image
   */
  url: string
  /**
   * Width of the image in pixels
   */
  width: number
  /**
   * Height of the image in pixels
   */
  height: number
}

export interface myTrashedMedia_myTrashedMedia_highRes {
  __typename: 'MediaURL'
  /**
   * URL for previewing the image
   */
  url: string
}

export interface myTrashedMedia_myTrashedMedia_videoWeb {
  __typename: 'MediaURL'
  /**
   * URL for previewing the image
   */
  url: string
}

export interface myTrashedMedia_myTrashedMedia {
  __typename: 'Media'
  id: string
  /**
   * The date the image was shot or the date it was imported as a fallback
   */
  date: Time
  type: MediaType
  /**
   * A short string that can be used to generate a blured version of the media, to show while the original is loading
   */
  blurhash: string | null
  /**
   * URL to display the media in a smaller resolution
   */
  thumbnail: myTrashedMedia_myTrashedMedia_thumbnail | null
  /**
   * URL to display the photo in full resolution, will be null for videos
   */
  highRes: myTrashedMedia_myTrashedMedia_highRes | null
  /**
   * URL to get the video in a web format that can be played in the browser, will be null for photos
   */
  videoWeb: myTrashedMedia_myTrashedMedia_videoWeb | null
  favorite: boolean
}

export interface myTrashedMedia {
  /**
   * List of media in the trash, in albums owned by the logged in admin
   */
  myTrashedMedia: myTrashedMedia_myTrashedMedia[]
}
