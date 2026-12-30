/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import {
  FaceGroupFilter,
  FaceGroupOrder,
} from './../../../__generated__/globalTypes'

// ====================================================
// GraphQL query operation: myFaces
// ====================================================

export interface myFaces_myFaceGroups_coverFace_rectangle {
  __typename: 'FaceRectangle'
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export interface myFaces_myFaceGroups_coverFace_media_thumbnail {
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

export interface myFaces_myFaceGroups_coverFace_media {
  __typename: 'Media'
  id: string
  title: string
  /**
   * URL to display the media in a smaller resolution
   */
  thumbnail: myFaces_myFaceGroups_coverFace_media_thumbnail | null
}

export interface myFaces_myFaceGroups_coverFace {
  __typename: 'ImageFace'
  id: string
  /**
   * A bounding box of where on the image the face is present
   */
  rectangle: myFaces_myFaceGroups_coverFace_rectangle
  /**
   * A reference to the image the face appears on
   */
  media: myFaces_myFaceGroups_coverFace_media
}

export interface myFaces_myFaceGroups {
  __typename: 'FaceGroup'
  id: string
  /**
   * The name of the person
   */
  label: string | null
  /**
   * The name of the group the person belongs to, for the faces on its photos; null for a person of the user's own photos
   */
  ownerGroupName: string | null
  /**
   * The total number of images in this collection
   */
  imageFaceCount: number
  /**
   * Whether the user hid the person from their people page
   */
  hidden: boolean
  /**
   * Whether the user may rename or merge the person: an admin, or who owns photos of them
   */
  canEdit: boolean
  /**
   * The face that shows the person: the one chosen for it, else the newest
   */
  coverFace: myFaces_myFaceGroups_coverFace | null
}

export interface myFaces {
  /**
   * Get a list of `FaceGroup`s for the logged in user
   */
  myFaceGroups: myFaces_myFaceGroups[]
}

export interface myFacesVariables {
  limit?: number | null
  offset?: number | null
  onlyNamed?: boolean | null
  search?: string | null
  filter?: FaceGroupFilter | null
  order?: FaceGroupOrder | null
}
