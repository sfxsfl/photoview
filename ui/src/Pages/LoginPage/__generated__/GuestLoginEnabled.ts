/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: GuestLoginEnabled
// ====================================================

export interface GuestLoginEnabled_siteInfo {
  __typename: "SiteInfo";
  /**
   * Whether the login page offers a button to sign in as guest, without a password
   */
  guestLoginEnabled: boolean;
}

export interface GuestLoginEnabled {
  siteInfo: GuestLoginEnabled_siteInfo;
}
