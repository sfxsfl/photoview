/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import {
  SharedMediaOrder,
  OrderDirection,
  MediaType,
} from "./../../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: sharedWithMeMediaPage
// ====================================================

export interface sharedWithMeMediaPage_sharedWithMeMedia_sharedBy {
  __typename: "User";
  id: string;
  username: string;
}

export interface sharedWithMeMediaPage_sharedWithMeMedia_media_thumbnail {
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

export interface sharedWithMeMediaPage_sharedWithMeMedia_media_highRes {
  __typename: "MediaURL";
  /**
   * URL for previewing the image
   */
  url: string;
}

export interface sharedWithMeMediaPage_sharedWithMeMedia_media_videoWeb {
  __typename: "MediaURL";
  /**
   * URL for previewing the image
   */
  url: string;
}

export interface sharedWithMeMediaPage_sharedWithMeMedia_media {
  __typename: "Media";
  id: string;
  /**
   * The date the image was shot or the date it was imported as a fallback
   */
  date: Time;
  type: MediaType;
  /**
   * A short string that can be used to generate a blured version of the media, to show while the original is loading
   */
  blurhash: string | null;
  /**
   * URL to display the media in a smaller resolution
   */
  thumbnail: sharedWithMeMediaPage_sharedWithMeMedia_media_thumbnail | null;
  /**
   * URL to display the photo in full resolution, will be null for videos
   */
  highRes: sharedWithMeMediaPage_sharedWithMeMedia_media_highRes | null;
  /**
   * URL to get the video in a web format that can be played in the browser, will be null for photos
   */
  videoWeb: sharedWithMeMediaPage_sharedWithMeMedia_media_videoWeb | null;
  favorite: boolean;
}

export interface sharedWithMeMediaPage_sharedWithMeMedia {
  __typename: "SharedMediaItem";
  sharedAt: Time;
  sharedBy: sharedWithMeMediaPage_sharedWithMeMedia_sharedBy;
  media: sharedWithMeMediaPage_sharedWithMeMedia_media;
}

export interface sharedWithMeMediaPage {
  /**
   * Every media others shared with the logged in user or their groups: media
   * shared on its own and all media in shared albums and their sub-albums.
   * Each media appears once, with the earliest share. Trashed media is left out.
   */
  sharedWithMeMedia: sharedWithMeMediaPage_sharedWithMeMedia[];
}

export interface sharedWithMeMediaPageVariables {
  sharedById?: string | null;
  orderBy?: SharedMediaOrder | null;
  orderDirection?: OrderDirection | null;
}
