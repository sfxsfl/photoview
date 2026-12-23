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
// GraphQL query operation: sharedByMeMediaPage
// ====================================================

export interface sharedByMeMediaPage_sharedByMeMedia_media_thumbnail {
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

export interface sharedByMeMediaPage_sharedByMeMedia_media_highRes {
  __typename: "MediaURL";
  /**
   * URL for previewing the image
   */
  url: string;
}

export interface sharedByMeMediaPage_sharedByMeMedia_media_videoWeb {
  __typename: "MediaURL";
  /**
   * URL for previewing the image
   */
  url: string;
}

export interface sharedByMeMediaPage_sharedByMeMedia_media {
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
  thumbnail: sharedByMeMediaPage_sharedByMeMedia_media_thumbnail | null;
  /**
   * URL to display the photo in full resolution, will be null for videos
   */
  highRes: sharedByMeMediaPage_sharedByMeMedia_media_highRes | null;
  /**
   * URL to get the video in a web format that can be played in the browser, will be null for photos
   */
  videoWeb: sharedByMeMediaPage_sharedByMeMedia_media_videoWeb | null;
  favorite: boolean;
}

export interface sharedByMeMediaPage_sharedByMeMedia {
  __typename: "SharedMediaItem";
  sharedAt: Time;
  media: sharedByMeMediaPage_sharedByMeMedia_media;
}

export interface sharedByMeMediaPage {
  /**
   * Every media the logged in user shared with one group or user, given by
   * groupId or userId: media shared on its own and all media in shared albums.
   */
  sharedByMeMedia: sharedByMeMediaPage_sharedByMeMedia[];
}

export interface sharedByMeMediaPageVariables {
  groupId?: string | null;
  userId?: string | null;
  orderBy?: SharedMediaOrder | null;
  orderDirection?: OrderDirection | null;
}
