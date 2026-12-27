/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { FaceAnalysisState } from "./../../../../__generated__/globalTypes";

// ====================================================
// GraphQL mutation operation: analyzeMediaFaces
// ====================================================

export interface analyzeMediaFaces_analyzeMediaFaces {
  __typename: "FaceAnalysisInfo";
  state: FaceAnalysisState;
  /**
   * the faces found
   */
  faces: number;
  /**
   * why the photo could not be analyzed
   */
  error: string | null;
  analyzedAt: any | null;
  /**
   * the face service is paused in the settings
   */
  paused: boolean;
  /**
   * the face service asked for photos in the last few minutes
   */
  serviceOnline: boolean;
}

export interface analyzeMediaFaces {
  /**
   * Have the faces of a photo found again, next before all other photos. Names, "is not"
   * answers and places without a face stay. Returns the state of its analysis
   */
  analyzeMediaFaces: analyzeMediaFaces_analyzeMediaFaces;
}

export interface analyzeMediaFacesVariables {
  mediaID: string;
}
