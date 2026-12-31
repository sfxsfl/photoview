/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: sharedByMePage
// ====================================================

export interface sharedByMePage_sharedByMe_albums_group {
  __typename: "UserGroup";
  id: string;
  name: string;
}

export interface sharedByMePage_sharedByMe_albums_user {
  __typename: "User";
  id: string;
  username: string;
}

export interface sharedByMePage_sharedByMe_albums_album_thumbnail_thumbnail {
  __typename: "MediaURL";
  /**
   * URL for previewing the image
   */
  url: string;
}

export interface sharedByMePage_sharedByMe_albums_album_thumbnail {
  __typename: "Media";
  id: string;
  /**
   * URL to display the media in a smaller resolution
   */
  thumbnail: sharedByMePage_sharedByMe_albums_album_thumbnail_thumbnail | null;
}

export interface sharedByMePage_sharedByMe_albums_album {
  __typename: "Album";
  id: string;
  title: string;
  /**
   * An image in this album used for previewing this album
   */
  thumbnail: sharedByMePage_sharedByMe_albums_album_thumbnail | null;
}

export interface sharedByMePage_sharedByMe_albums {
  __typename: "AlbumShare";
  id: string;
  /**
   * The group the album is shared with, if it is shared with a group
   */
  group: sharedByMePage_sharedByMe_albums_group | null;
  /**
   * The user the album is shared with, if it is shared with a single user
   */
  user: sharedByMePage_sharedByMe_albums_user | null;
  album: sharedByMePage_sharedByMe_albums_album;
}

export interface sharedByMePage_sharedByMe_media_group {
  __typename: "UserGroup";
  id: string;
  name: string;
}

export interface sharedByMePage_sharedByMe_media_user {
  __typename: "User";
  id: string;
  username: string;
}

export interface sharedByMePage_sharedByMe_media_media_thumbnail {
  __typename: "MediaURL";
  /**
   * URL for previewing the image
   */
  url: string;
}

export interface sharedByMePage_sharedByMe_media_media {
  __typename: "Media";
  id: string;
  title: string;
  /**
   * URL to display the media in a smaller resolution
   */
  thumbnail: sharedByMePage_sharedByMe_media_media_thumbnail | null;
}

export interface sharedByMePage_sharedByMe_media {
  __typename: "MediaShare";
  id: string;
  /**
   * The group the media is shared with, if it is shared with a group
   */
  group: sharedByMePage_sharedByMe_media_group | null;
  /**
   * The user the media is shared with, if it is shared with a single user
   */
  user: sharedByMePage_sharedByMe_media_user | null;
  media: sharedByMePage_sharedByMe_media_media;
}

export interface sharedByMePage_sharedByMe {
  __typename: "SharedItems";
  albums: sharedByMePage_sharedByMe_albums[];
  media: sharedByMePage_sharedByMe_media[];
}

export interface sharedByMePage {
  /**
   * Everything the logged in user shared
   */
  sharedByMe: sharedByMePage_sharedByMe;
}
