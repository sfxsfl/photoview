/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: unpublishMedia
// ====================================================

export interface unpublishMedia_unpublishMedia {
  __typename: "MoveMediaResult";
  failed: string[];
}

export interface unpublishMedia {
  unpublishMedia: unpublishMedia_unpublishMedia;
}

export interface unpublishMediaVariables {
  ids: string[];
}
