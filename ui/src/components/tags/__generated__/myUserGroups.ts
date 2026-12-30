/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: myUserGroups
// ====================================================

export interface myUserGroups_myUserGroups {
  __typename: 'UserGroup'
  id: string
  name: string
}

export interface myUserGroups {
  /**
   * The groups the user is a member of, to share tags with
   */
  myUserGroups: myUserGroups_myUserGroups[]
}
