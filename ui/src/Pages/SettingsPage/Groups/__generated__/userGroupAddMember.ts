/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: userGroupAddMember
// ====================================================

export interface userGroupAddMember_userGroupAddMember {
  __typename: 'UserGroup'
  id: string
}

export interface userGroupAddMember {
  userGroupAddMember: userGroupAddMember_userGroupAddMember
}

export interface userGroupAddMemberVariables {
  groupId: string
  userId: string
}
