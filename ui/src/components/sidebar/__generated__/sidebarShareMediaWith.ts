/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: sidebarShareMediaWith
// ====================================================

export interface sidebarShareMediaWith_shareMediaWith {
  __typename: "MediaShare";
  id: string;
}

export interface sidebarShareMediaWith {
  /**
   * Share a single media with a group or a user. Give either groupId or userId.
   */
  shareMediaWith: sidebarShareMediaWith_shareMediaWith;
}

export interface sidebarShareMediaWithVariables {
  mediaId: string;
  groupId?: string | null;
  userId?: string | null;
}
