/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: restoreMedia
// ====================================================

export interface restoreMedia_restoreMedia {
  __typename: "Media";
  id: string;
  trashed: boolean;
}

export interface restoreMedia {
  /**
   * Restore the given media from the trash. Nothing is restored if the user doesn't own one of them.
   */
  restoreMedia: restoreMedia_restoreMedia[];
}

export interface restoreMediaVariables {
  mediaIds: string[];
}
