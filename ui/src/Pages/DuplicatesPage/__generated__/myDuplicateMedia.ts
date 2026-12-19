/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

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

export interface myDuplicateMedia_myDuplicateMedia_media_album {
  __typename: 'Album'
  id: string
  title: string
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
   * The album that holds the media
   */
  album: myDuplicateMedia_myDuplicateMedia_media_album
}

export interface myDuplicateMedia_myDuplicateMedia {
  __typename: 'DuplicateMediaSet'
  /**
   * SHA-256 checksum of the content the files share
   */
  checksum: string
  /**
   * The identical files, at least two, ordered by path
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
