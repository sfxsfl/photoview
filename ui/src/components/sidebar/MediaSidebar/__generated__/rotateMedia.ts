/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: rotateMedia
// ====================================================

export interface rotateMedia_rotateMedia_thumbnail {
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

export interface rotateMedia_rotateMedia_highRes {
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

export interface rotateMedia_rotateMedia_faces_rectangle {
  __typename: 'FaceRectangle'
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export interface rotateMedia_rotateMedia_faces {
  __typename: 'ImageFace'
  id: string
  rectangle: rotateMedia_rotateMedia_faces_rectangle
}

export interface rotateMedia_rotateMedia {
  __typename: 'Media'
  id: string
  /**
   * Degrees (0, 90, 180 or 270) a user turned the photo clockwise, applied to its thumbnail and high-res image
   */
  rotation: number
  /**
   * A short string that can be used to generate a blured version of the media, to show while the original is loading
   */
  blurhash: string | null
  /**
   * URL to display the media in a smaller resolution
   */
  thumbnail: rotateMedia_rotateMedia_thumbnail | null
  /**
   * URL to display the photo in full resolution, will be null for videos
   */
  highRes: rotateMedia_rotateMedia_highRes | null
  /**
   * A list of faces present on the image
   */
  faces: rotateMedia_rotateMedia_faces[]
}

export interface rotateMedia {
  /**
   * Turn a photo clockwise by degrees, a multiple of 90; negative turns it counterclockwise.
   * The file is never touched on disk: only its thumbnail and high-res image are generated again.
   * The user must own the album of the photo.
   */
  rotateMedia: rotateMedia_rotateMedia
}

export interface rotateMediaVariables {
  mediaId: string
  degrees: number
}
