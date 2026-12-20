/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: setFaceGroupPinned
// ====================================================

export interface setFaceGroupPinned_setFaceGroupPinned {
  __typename: "FaceGroup";
  id: string;
  /**
   * Whether the logged in user pinned this person to the side menu
   */
  pinned: boolean;
}

export interface setFaceGroupPinned {
  /**
   * Pin a person to the side menu of the logged in user, or unpin it
   */
  setFaceGroupPinned: setFaceGroupPinned_setFaceGroupPinned;
}

export interface setFaceGroupPinnedVariables {
  faceGroupID: string;
  pinned: boolean;
}
