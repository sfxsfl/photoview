/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: sharedWithMePage
// ====================================================

export interface sharedWithMePage_sharedWithMe_albums_sharedBy {
  __typename: "User";
  id: string;
  username: string;
}

export interface sharedWithMePage_sharedWithMe_albums_album_thumbnail_thumbnail {
  __typename: "MediaURL";
  /**
   * URL for previewing the image
   */
  url: string;
}

export interface sharedWithMePage_sharedWithMe_albums_album_thumbnail {
  __typename: "Media";
  id: string;
  /**
   * URL to display the media in a smaller resolution
   */
  thumbnail: sharedWithMePage_sharedWithMe_albums_album_thumbnail_thumbnail | null;
}

export interface sharedWithMePage_sharedWithMe_albums_album {
  __typename: "Album";
  id: string;
  title: string;
  /**
   * An image in this album used for previewing this album
   */
  thumbnail: sharedWithMePage_sharedWithMe_albums_album_thumbnail | null;
}

export interface sharedWithMePage_sharedWithMe_albums {
  __typename: "AlbumShare";
  id: string;
  /**
   * The user who shared the album
   */
  sharedBy: sharedWithMePage_sharedWithMe_albums_sharedBy;
  album: sharedWithMePage_sharedWithMe_albums_album;
}

export interface sharedWithMePage_sharedWithMe_media_sharedBy {
  __typename: "User";
  id: string;
  username: string;
}

export interface sharedWithMePage_sharedWithMe_media {
  __typename: "MediaShare";
  id: string;
  /**
   * The user who shared the media
   */
  sharedBy: sharedWithMePage_sharedWithMe_media_sharedBy;
}

export interface sharedWithMePage_sharedWithMe {
  __typename: "SharedItems";
  albums: sharedWithMePage_sharedWithMe_albums[];
  media: sharedWithMePage_sharedWithMe_media[];
}

export interface sharedWithMePage {
  /**
   * Albums and media other users shared with the logged in user or their groups
   */
  sharedWithMe: sharedWithMePage_sharedWithMe;
}
