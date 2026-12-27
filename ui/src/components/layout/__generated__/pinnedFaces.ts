/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: pinnedFaces
// ====================================================

export interface pinnedFaces_myPinnedFaceGroups_coverFace_rectangle {
  __typename: "FaceRectangle";
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface pinnedFaces_myPinnedFaceGroups_coverFace_media_thumbnail {
  __typename: "MediaURL";
  /**
   * URL for previewing the image
   */
  url: string;
  /**
   * Width of the image in pixels
   */
  width: number;
  /**
   * Height of the image in pixels
   */
  height: number;
}

export interface pinnedFaces_myPinnedFaceGroups_coverFace_media {
  __typename: "Media";
  id: string;
  title: string;
  /**
   * URL to display the media in a smaller resolution
   */
  thumbnail: pinnedFaces_myPinnedFaceGroups_coverFace_media_thumbnail | null;
}

export interface pinnedFaces_myPinnedFaceGroups_coverFace {
  __typename: "ImageFace";
  id: string;
  /**
   * A bounding box of where on the image the face is present
   */
  rectangle: pinnedFaces_myPinnedFaceGroups_coverFace_rectangle;
  /**
   * A reference to the image the face appears on
   */
  media: pinnedFaces_myPinnedFaceGroups_coverFace_media;
}

export interface pinnedFaces_myPinnedFaceGroups {
  __typename: "FaceGroup";
  id: string;
  /**
   * The name of the person
   */
  label: string | null;
  /**
   * The face that shows the person: the one chosen for it, else the newest
   */
  coverFace: pinnedFaces_myPinnedFaceGroups_coverFace | null;
}

export interface pinnedFaces {
  /**
   * The people the logged in user pinned to the side menu, in the order they were pinned
   */
  myPinnedFaceGroups: pinnedFaces_myPinnedFaceGroups[];
}
