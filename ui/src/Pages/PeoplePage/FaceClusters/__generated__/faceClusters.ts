/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: faceClusters
// ====================================================

export interface faceClusters_faceClusters_clusters_suggestion {
  __typename: "FaceGroup";
  id: string;
  label: string | null;
}

export interface faceClusters_faceClusters_clusters_faceGroups_coverFace_rectangle {
  __typename: "FaceRectangle";
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface faceClusters_faceClusters_clusters_faceGroups_coverFace_media_thumbnail {
  __typename: "MediaURL";
  url: string;
  width: number;
  height: number;
}

export interface faceClusters_faceClusters_clusters_faceGroups_coverFace_media {
  __typename: "Media";
  id: string;
  title: string;
  thumbnail: faceClusters_faceClusters_clusters_faceGroups_coverFace_media_thumbnail | null;
}

export interface faceClusters_faceClusters_clusters_faceGroups_coverFace {
  __typename: "ImageFace";
  id: string;
  rectangle: faceClusters_faceClusters_clusters_faceGroups_coverFace_rectangle;
  media: faceClusters_faceClusters_clusters_faceGroups_coverFace_media;
}

export interface faceClusters_faceClusters_clusters_faceGroups {
  __typename: "FaceGroup";
  id: string;
  imageFaceCount: number;
  coverFace: faceClusters_faceClusters_clusters_faceGroups_coverFace | null;
}

export interface faceClusters_faceClusters_clusters {
  __typename: "FaceCluster";
  /**
   * How many faces the persons have together
   */
  faceCount: number;
  /**
   * A named person the faces may be
   */
  suggestion: faceClusters_faceClusters_clusters_suggestion | null;
  /**
   * The persons, the one with the most faces first
   */
  faceGroups: faceClusters_faceClusters_clusters_faceGroups[];
}

export interface faceClusters_faceClusters {
  __typename: "FaceClusterList";
  /**
   * The groups are being computed: ask again in a moment
   */
  computing: boolean;
  /**
   * When the groups were computed, null before the first time
   */
  computedAt: any | null;
  /**
   * How many groups the user sees in all
   */
  total: number;
  /**
   * The groups of the page, the most faces first
   */
  clusters: faceClusters_faceClusters_clusters[];
}

export interface faceClusters {
  /**
   * The unnamed persons the user may change, grouped by how alike they look; the first call computes the groups
   */
  faceClusters: faceClusters_faceClusters;
}

export interface faceClustersVariables {
  limit?: number | null;
  offset?: number | null;
}
