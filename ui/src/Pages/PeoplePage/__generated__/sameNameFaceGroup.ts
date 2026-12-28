/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: sameNameFaceGroup
// ====================================================

export interface sameNameFaceGroup_sameNameFaceGroup {
  __typename: "FaceGroup";
  id: string;
  /**
   * The name of the person
   */
  label: string | null;
  imageFaceCount: number;
}

export interface sameNameFaceGroup {
  /**
   * Another person of the same name and the same owner as the person, the one
   * with the most faces: naming the person so offers to put the two together.
   * Null when there is none.
   */
  sameNameFaceGroup: sameNameFaceGroup_sameNameFaceGroup | null;
}

export interface sameNameFaceGroupVariables {
  faceGroupID: string;
  label: string;
}
