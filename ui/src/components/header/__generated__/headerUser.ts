/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: headerUser
// ====================================================

export interface headerUser_myUser {
  __typename: "User";
  id: string;
  username: string;
}

export interface headerUser {
  /**
   * Information about the currently logged in user
   */
  myUser: headerUser_myUser;
}
