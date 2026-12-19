/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: sidebarShareTargets
// ====================================================

export interface sidebarShareTargets_shareTargets_groups {
  __typename: "UserGroup";
  id: string;
  name: string;
}

export interface sidebarShareTargets_shareTargets_users {
  __typename: "User";
  id: string;
  username: string;
}

export interface sidebarShareTargets_shareTargets {
  __typename: "ShareTargets";
  groups: sidebarShareTargets_shareTargets_groups[];
  users: sidebarShareTargets_shareTargets_users[];
}

export interface sidebarShareTargets {
  /**
   * Groups and users the logged in user can share with
   */
  shareTargets: sidebarShareTargets_shareTargets;
}
