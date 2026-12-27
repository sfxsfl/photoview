/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: serverLog
// ====================================================

export interface serverLog_serverLog {
  __typename: "LogEntry";
  time: any;
  message: string;
}

export interface serverLog {
  /**
   * The latest lines of the server log, the newest first: up to limit lines that
   * contain filter, case ignored. Kept in memory since the server started
   */
  serverLog: serverLog_serverLog[];
}

export interface serverLogVariables {
  limit?: number | null;
  filter?: string | null;
}
