/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: personShareGroups
// ====================================================

export interface personShareGroups_faceGroup_shareGroups {
  __typename: 'UserGroup'
  id: string
  name: string
}

export interface personShareGroups_faceGroup {
  __typename: 'FaceGroup'
  id: string
  /**
   * The groups the user may share their own photos of the person with, see publishPersonMedia
   */
  shareGroups: personShareGroups_faceGroup_shareGroups[]
}

export interface personShareGroups {
  faceGroup: personShareGroups_faceGroup
}

export interface personShareGroupsVariables {
  id: string
}
