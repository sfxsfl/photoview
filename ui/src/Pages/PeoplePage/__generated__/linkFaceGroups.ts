/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: linkFaceGroups
// ====================================================

export interface linkFaceGroups_linkFaceGroups {
  __typename: "FaceGroup";
  id: string;
  label: string | null;
  imageFaceCount: number;
}

export interface linkFaceGroups {
  linkFaceGroups: linkFaceGroups_linkFaceGroups;
}

export interface linkFaceGroupsVariables {
  primary: string;
  ids: string[];
}
