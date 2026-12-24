/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { DuplicateMatch } from './../../../__generated__/globalTypes'

// ====================================================
// GraphQL query operation: myDuplicateMedia
// ====================================================

export interface myDuplicateMedia_myDuplicateMedia_media_thumbnail {
  __typename: 'MediaURL'
  /**
   * URL for previewing the image
   */
  url: string
}

export interface myDuplicateMedia_myDuplicateMedia_media_highRes {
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

export interface myDuplicateMedia_myDuplicateMedia_media_album {
  __typename: 'Album'
  id: string
  title: string
}

export interface myDuplicateMedia_myDuplicateMedia_media_exif {
  __typename: 'MediaEXIF'
  id: string
  /**
   * The model name of the camera
   */
  camera: string | null
  /**
   * The maker of the camera
   */
  maker: string | null
  /**
   * The date the image was taken
   */
  dateShot: string | null
}

export interface myDuplicateMedia_myDuplicateMedia_media {
  __typename: 'Media'
  id: string
  title: string
  /**
   * Local filepath for the media
   */
  path: string
  /**
   * Size of the file in bytes, known once the scanner has computed its checksum
   */
  fileSize: number | null
  /**
   * SHA-256 checksum of the file, known once the scanner has computed it
   */
  checksum: string | null
  /**
   * The date the image was shot or the date it was imported as a fallback
   */
  date: Time
  /**
   * A short string that can be used to generate a blured version of the media, to show while the original is loading
   */
  blurhash: string | null
  /**
   * URL to display the media in a smaller resolution
   */
  thumbnail: myDuplicateMedia_myDuplicateMedia_media_thumbnail | null
  /**
   * URL to display the photo in full resolution, will be null for videos
   */
  highRes: myDuplicateMedia_myDuplicateMedia_media_highRes | null
  /**
   * The album that holds the media
   */
  album: myDuplicateMedia_myDuplicateMedia_media_album
  exif: myDuplicateMedia_myDuplicateMedia_media_exif | null
}

export interface myDuplicateMedia_myDuplicateMedia {
  __typename: 'DuplicateMediaSet'
  /**
   * What the files share: their checksum, or their file name in lower case
   */
  key: string
  /**
   * SHA-256 checksum of the content the files share, null for FILE_NAME sets
   */
  checksum: string | null
  /**
   * The files, at least two, ordered by path
   */
  media: myDuplicateMedia_myDuplicateMedia_media[]
}

export interface myDuplicateMedia {
  /**
   * Sets of identical files among the media the user can see: their own albums
   * and their groups' albums. Media in the trash is left out.
   */
  myDuplicateMedia: myDuplicateMedia_myDuplicateMedia[]
}

export interface myDuplicateMediaVariables {
  match?: DuplicateMatch | null
  limit: number
  offset: number
}
