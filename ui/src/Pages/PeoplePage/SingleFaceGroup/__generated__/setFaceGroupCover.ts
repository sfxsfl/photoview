/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: setFaceGroupCover
// ====================================================

export interface setFaceGroupCover_setFaceGroupCover {
  __typename: "FaceGroup";
  id: string;
}

export interface setFaceGroupCover {
  /**
   * Show the person by this face of theirs, e.g. on the people page
   */
  setFaceGroupCover: setFaceGroupCover_setFaceGroupCover;
}

export interface setFaceGroupCoverVariables {
  faceGroupID: string;
  imageFaceID: string;
}
