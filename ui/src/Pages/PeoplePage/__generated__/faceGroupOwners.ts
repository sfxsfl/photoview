/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: faceGroupOwners
// ====================================================

export interface faceGroupOwners_myFaceGroupOwners {
  __typename: "UserGroup";
  id: string;
  name: string;
}

export interface faceGroupOwners {
  /**
   * The groups whose persons the user sees, to filter the people page by
   */
  myFaceGroupOwners: faceGroupOwners_myFaceGroupOwners[];
}
