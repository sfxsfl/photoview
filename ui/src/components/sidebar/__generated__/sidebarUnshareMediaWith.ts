/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: sidebarUnshareMediaWith
// ====================================================

export interface sidebarUnshareMediaWith_unshareMediaWith {
  __typename: "MediaShare";
  id: string;
}

export interface sidebarUnshareMediaWith {
  /**
   * Stop sharing a media with the group or user of the share
   */
  unshareMediaWith: sidebarUnshareMediaWith_unshareMediaWith;
}

export interface sidebarUnshareMediaWithVariables {
  shareId: string;
}
