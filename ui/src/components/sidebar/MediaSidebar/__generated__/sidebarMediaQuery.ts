/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { MediaType, FaceAnalysisState } from "./../../../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: sidebarMediaQuery
// ====================================================

export interface sidebarMediaQuery_media_highRes {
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

export interface sidebarMediaQuery_media_thumbnail {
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

export interface sidebarMediaQuery_media_videoWeb {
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

export interface sidebarMediaQuery_media_videoMetadata {
  __typename: "VideoMetadata";
  id: string;
  width: number;
  height: number;
  duration: number;
  codec: string | null;
  framerate: number | null;
  bitrate: string | null;
  colorProfile: string | null;
  audio: string | null;
}

export interface sidebarMediaQuery_media_exif_coordinates {
  __typename: "Coordinates";
  /**
   * GPS latitude in degrees
   */
  latitude: number;
  /**
   * GPS longitude in degrees
   */
  longitude: number;
}

export interface sidebarMediaQuery_media_exif {
  __typename: "MediaEXIF";
  id: string;
  /**
   * The description of the image
   */
  description: string | null;
  /**
   * The model name of the camera
   */
  camera: string | null;
  /**
   * The maker of the camera
   */
  maker: string | null;
  /**
   * The name of the lens
   */
  lens: string | null;
  /**
   * The date when the photo is shot
   */
  dateShot: string | null;
  /**
   * The exposure time of the image
   */
  exposure: number | null;
  /**
   * The aperature stops of the image
   */
  aperture: number | null;
  /**
   * The ISO setting of the image
   */
  iso: number | null;
  /**
   * The focal length of the lens, when the image was taken
   */
  focalLength: number | null;
  /**
   * A formatted description of the flash settings, when the image was taken
   */
  flash: number | null;
  /**
   * An index describing the mode for adjusting the exposure of the image
   */
  exposureProgram: number | null;
  /**
   * GPS coordinates of where the image was taken
   */
  coordinates: sidebarMediaQuery_media_exif_coordinates | null;
}

export interface sidebarMediaQuery_media_album_path {
  __typename: "Album";
  id: string;
  title: string;
}

export interface sidebarMediaQuery_media_album {
  __typename: "Album";
  id: string;
  title: string;
  /**
   * A breadcrumb list of all parent albums down to this one
   */
  path: sidebarMediaQuery_media_album_path[];
}

export interface sidebarMediaQuery_media_faces_rectangle {
  __typename: "FaceRectangle";
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface sidebarMediaQuery_media_faces_faceGroup {
  __typename: "FaceGroup";
  id: string;
  /**
   * The name of the person
   */
  label: string | null;
  /**
   * The name of the group the person belongs to, for the faces on its photos; null for a person of the user's own photos
   */
  ownerGroupName: string | null;
  /**
   * The total number of images in this collection
   */
  imageFaceCount: number;
}

export interface sidebarMediaQuery_media_faces_media_thumbnail {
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

export interface sidebarMediaQuery_media_faces_media {
  __typename: "Media";
  id: string;
  title: string;
  /**
   * URL to display the media in a smaller resolution
   */
  thumbnail: sidebarMediaQuery_media_faces_media_thumbnail | null;
}

export interface sidebarMediaQuery_media_faces {
  __typename: "ImageFace";
  id: string;
  /**
   * A bounding box of where on the image the face is present
   */
  rectangle: sidebarMediaQuery_media_faces_rectangle;
  /**
   * The `FaceGroup` that contains this `ImageFace`
   */
  faceGroup: sidebarMediaQuery_media_faces_faceGroup;
  /**
   * A reference to the image the face appears on
   */
  media: sidebarMediaQuery_media_faces_media;
  /**
   * Whether the person was added to the photo by hand, by the name only, instead of found by face detection
   */
  manual: boolean;
  /**
   * Whether a user gave the face its person, rather than face recognition
   */
  confirmed: boolean;
}

export interface sidebarMediaQuery_media_personCollections {
  __typename: "PersonCollection";
  id: string;
  name: string;
}

export interface sidebarMediaQuery_media_faceAnalysis {
  __typename: "FaceAnalysisInfo";
  state: FaceAnalysisState;
  /**
   * the faces found
   */
  faces: number;
  /**
   * why the photo could not be analyzed
   */
  error: string | null;
  analyzedAt: any | null;
  /**
   * the face service is paused in the settings
   */
  paused: boolean;
  /**
   * the face service asked for photos in the last few minutes
   */
  serviceOnline: boolean;
}

export interface sidebarMediaQuery_media {
  __typename: "Media";
  id: string;
  title: string;
  type: MediaType;
  /**
   * Whether the media is in the trash. Trashed media stays on disk but is hidden from the gallery
   */
  trashed: boolean;
  /**
   * Whether the logged in user may move the media to the trash or restore it: the owner of its folder and admins
   */
  canTrash: boolean;
  /**
   * URL to display the photo in full resolution, will be null for videos
   */
  highRes: sidebarMediaQuery_media_highRes | null;
  /**
   * URL to display the media in a smaller resolution
   */
  thumbnail: sidebarMediaQuery_media_thumbnail | null;
  /**
   * URL to get the video in a web format that can be played in the browser, will be null for photos
   */
  videoWeb: sidebarMediaQuery_media_videoWeb | null;
  videoMetadata: sidebarMediaQuery_media_videoMetadata | null;
  exif: sidebarMediaQuery_media_exif | null;
  /**
   * The album that holds the media
   */
  album: sidebarMediaQuery_media_album;
  /**
   * A list of faces present on the image
   */
  faces: sidebarMediaQuery_media_faces[];
  /**
   * Whether the user may change the persons on the photo
   */
  canEditFaces: boolean;
  /**
   * The group whose persons the faces of the photo belong to; null for the photos of one user
   */
  faceOwnerGroupName: string | null;
  /**
   * How far the face analysis of the photo got; null for who may not change its persons
   */
  faceAnalysis: sidebarMediaQuery_media_faceAnalysis | null;
  /**
   * The groups of people the user sees that this photo was added to by hand
   */
  personCollections: sidebarMediaQuery_media_personCollections[];
}

export interface sidebarMediaQuery {
  /**
   * Get media by id, user must own the media or be admin.
   * If valid tokenCredentials are provided, the media may be retrived without further authentication
   */
  media: sidebarMediaQuery_media;
}

export interface sidebarMediaQueryVariables {
  id: string;
}
