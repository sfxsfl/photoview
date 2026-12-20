/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: changeMyPassword
// ====================================================

export interface changeMyPassword {
  /**
   * Change the logged in user's password. The current password must be given; refused for the guest account.
   */
  changeMyPassword: boolean;
}

export interface changeMyPasswordVariables {
  currentPassword: string;
  newPassword: string;
}
