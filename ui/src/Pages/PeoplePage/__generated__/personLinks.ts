/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: personLinks
// ====================================================

export interface personLinks_faceGroup_linkedFaceGroups {
  __typename: "FaceGroup";
  id: string;
  label: string | null;
  ownerGroupName: string | null;
  imageFaceCount: number;
}

export interface personLinks_faceGroup_linkedTo {
  __typename: "FaceGroup";
  id: string;
  label: string | null;
  ownerGroupName: string | null;
}

export interface personLinks_faceGroup {
  __typename: "FaceGroup";
  id: string;
  linkedFaceGroups: personLinks_faceGroup_linkedFaceGroups[];
  linkedTo: personLinks_faceGroup_linkedTo | null;
}

export interface personLinks {
  faceGroup: personLinks_faceGroup;
}

export interface personLinksVariables {
  id: string;
}
