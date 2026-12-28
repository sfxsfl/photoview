package models

import "time"

// FaceCluster are unnamed persons that look alike: probably one person.
type FaceCluster struct {
	FaceGroups []*FaceGroup
	FaceCount  int
	Suggestion *FaceGroup
}

// FaceClusterList is a page of the groups of unnamed persons a user sees.
type FaceClusterList struct {
	Computing  bool
	ComputedAt *time.Time
	Total      int
	Clusters   []*FaceCluster
}
