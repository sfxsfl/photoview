/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: userGroupRemoveMember
// ====================================================

export interface userGroupRemoveMember_userGroupRemoveMember {
  __typename: 'UserGroup'
  id: string
}

export interface userGroupRemoveMember {
  userGroupRemoveMember: userGroupRemoveMember_userGroupRemoveMember
}

export interface userGroupRemoveMemberVariables {
  groupId: string
  userId: string
}
