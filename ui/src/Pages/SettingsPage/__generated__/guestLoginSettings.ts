/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: guestLoginSettings
// ====================================================

export interface guestLoginSettings_siteInfo_guestUser {
  __typename: "User";
  id: string;
}

export interface guestLoginSettings_siteInfo {
  __typename: "SiteInfo";
  /**
   * The account guests sign in as, null if guest login is off
   */
  guestUser: guestLoginSettings_siteInfo_guestUser | null;
}

export interface guestLoginSettings_user {
  __typename: "User";
  id: string;
  username: string;
  /**
   * Whether or not the user has admin privileges
   */
  admin: boolean;
}

export interface guestLoginSettings {
  siteInfo: guestLoginSettings_siteInfo;
  /**
   * List of registered users, must be admin to call
   */
  user: guestLoginSettings_user[];
}
