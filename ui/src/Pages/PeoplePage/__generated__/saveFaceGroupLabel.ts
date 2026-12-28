/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: saveFaceGroupLabel
// ====================================================

export interface saveFaceGroupLabel_setFaceGroupLabel {
  __typename: "FaceGroup";
  id: string;
  /**
   * The name of the person
   */
  label: string | null;
}

export interface saveFaceGroupLabel {
  /**
   * Assign a label to a face group, set label to null to remove the current one
   */
  setFaceGroupLabel: saveFaceGroupLabel_setFaceGroupLabel;
}

export interface saveFaceGroupLabelVariables {
  groupID: string;
  label?: string | null;
}
