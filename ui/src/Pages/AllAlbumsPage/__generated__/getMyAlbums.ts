/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { OrderDirection } from "./../../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: getMyAlbums
// ====================================================

export interface getMyAlbums_myAlbums_thumbnail_thumbnail {
  __typename: "MediaURL";
  /**
   * URL for previewing the image
   */
  url: string;
}

export interface getMyAlbums_myAlbums_thumbnail {
  __typename: "Media";
  id: string;
  /**
   * URL to display the media in a smaller resolution
   */
  thumbnail: getMyAlbums_myAlbums_thumbnail_thumbnail | null;
}

export interface getMyAlbums_myAlbums {
  __typename: "Album";
  id: string;
  title: string;
  /**
   * An image in this album used for previewing this album
   */
  thumbnail: getMyAlbums_myAlbums_thumbnail | null;
  /**
   * Number of photos and videos directly in this album, without the trashed ones
   */
  mediaCount: number;
  /**
   * Number of albums directly inside this album
   */
  subAlbumCount: number;
  /**
   * When the album was last updated by the scanner
   */
  updatedAt: Time;
}

export interface getMyAlbums {
  /**
   * List of albums owned by the logged in user.
   */
  myAlbums: getMyAlbums_myAlbums[];
}

export interface getMyAlbumsVariables {
  orderBy?: string | null;
  orderDirection?: OrderDirection | null;
}
