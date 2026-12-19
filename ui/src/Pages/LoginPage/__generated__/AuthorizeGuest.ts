/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: AuthorizeGuest
// ====================================================

export interface AuthorizeGuest_authorizeGuest {
  __typename: "AuthorizeResult";
  success: boolean;
  /**
   * A textual status message describing the result, can be used to show an error message when `success` is false
   */
  status: string;
  /**
   * An access token used to authenticate new API requests as the newly authorized user. Is present when success is true
   */
  token: string | null;
}

export interface AuthorizeGuest {
  /**
   * Signs in as the guest account, if the admin enabled guest login
   */
  authorizeGuest: AuthorizeGuest_authorizeGuest;
}
