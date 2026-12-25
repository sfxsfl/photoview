/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: favoriteMediaList
// ====================================================

export interface favoriteMediaList_favoriteMediaList {
  __typename: "Media";
  id: string;
  favorite: boolean;
}

export interface favoriteMediaList {
  /**
   * Mark or unmark all of the given media as favorites. Nothing changes if the user can't see one of them.
   */
  favoriteMediaList: favoriteMediaList_favoriteMediaList[];
}

export interface favoriteMediaListVariables {
  mediaIds: string[];
  favorite: boolean;
}
