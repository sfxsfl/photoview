/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: refreshFaceClusters
// ====================================================

export interface refreshFaceClusters_refreshFaceClusters {
  __typename: "FaceClusterList";
  /**
   * The groups are being computed: ask again in a moment
   */
  computing: boolean;
}

export interface refreshFaceClusters {
  /**
   * Groups the unnamed persons anew, in the background
   */
  refreshFaceClusters: refreshFaceClusters_refreshFaceClusters;
}
