/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: sidebarMediaSharedWith
// ====================================================

export interface sidebarMediaSharedWith_media_sharedWith_group {
  __typename: "UserGroup";
  id: string;
  name: string;
}

export interface sidebarMediaSharedWith_media_sharedWith_user {
  __typename: "User";
  id: string;
  username: string;
}

export interface sidebarMediaSharedWith_media_sharedWith {
  __typename: "MediaShare";
  id: string;
  /**
   * The group the media is shared with, if it is shared with a group
   */
  group: sidebarMediaSharedWith_media_sharedWith_group | null;
  /**
   * The user the media is shared with, if it is shared with a single user
   */
  user: sidebarMediaSharedWith_media_sharedWith_user | null;
}

export interface sidebarMediaSharedWith_media {
  __typename: "Media";
  id: string;
  /**
   * Whether the logged in user may share this media: the owners of its album and admins
   */
  canShare: boolean;
  /**
   * Groups and users the media is shared with on its own. Empty unless canShare is true
   */
  sharedWith: sidebarMediaSharedWith_media_sharedWith[];
}

export interface sidebarMediaSharedWith {
  /**
   * Get media by id, user must own the media or be admin.
   * If valid tokenCredentials are provided, the media may be retrived without further authentication
   */
  media: sidebarMediaSharedWith_media;
}

export interface sidebarMediaSharedWithVariables {
  id: string;
}
