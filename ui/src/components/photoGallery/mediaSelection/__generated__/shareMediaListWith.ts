/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: shareMediaListWith
// ====================================================

export interface shareMediaListWith {
  /**
   * Share all of the given media with a group or a user. Give either groupId or userId.
   * Nothing is shared if the user may not share one of them. Returns how many media are shared.
   */
  shareMediaListWith: number;
}

export interface shareMediaListWithVariables {
  mediaIds: string[];
  groupId?: string | null;
  userId?: string | null;
}
