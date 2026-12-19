/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: setGuestUser
// ====================================================

export interface setGuestUser_setGuestUser {
  __typename: "User";
  id: string;
}

export interface setGuestUser {
  /**
   * Choose the account guests sign in as, or turn guest login off by passing null. Admin accounts are refused.
   */
  setGuestUser: setGuestUser_setGuestUser | null;
}

export interface setGuestUserVariables {
  userId?: string | null;
}
