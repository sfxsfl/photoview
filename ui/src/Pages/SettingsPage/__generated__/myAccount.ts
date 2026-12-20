/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: myAccount
// ====================================================

export interface myAccount_myUser {
  __typename: "User";
  id: string;
  /**
   * Whether this is the account the login page's Guest button signs in as
   */
  isGuestAccount: boolean;
}

export interface myAccount {
  /**
   * Information about the currently logged in user
   */
  myUser: myAccount_myUser;
}
