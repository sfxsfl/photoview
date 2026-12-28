/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: setFaceGroupsHidden
// ====================================================

export interface setFaceGroupsHidden {
  /**
   * Hide persons from the user's people page, or show them again. Only the user's people
   * page changes: photos, faces and names stay as they are. Returns how many persons changed
   */
  setFaceGroupsHidden: number;
}

export interface setFaceGroupsHiddenVariables {
  ids: string[];
  hidden: boolean;
}
