import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const accounts = sqliteTable("accounts", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const sessions = sqliteTable("sessions", {
  sessionHash: text("session_hash").primaryKey(),
  accountId: text("account_id").notNull().references(() => accounts.id),
  expiresAt: integer("expires_at").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const loginAttempts = sqliteTable("login_attempts", {
  key: text("key").primaryKey(),
  failures: integer("failures").notNull(),
  windowStartedAt: integer("window_started_at").notNull(),
});

export const studyEvents = sqliteTable("study_events", {
  eventId: text("event_id").primaryKey(),
  accountId: text("account_id").notNull().references(() => accounts.id),
  releaseId: text("release_id").notNull(),
  nodeId: text("node_id").notNull(),
  eventType: text("event_type").notNull(),
  payloadJson: text("payload_json").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const studyProgress = sqliteTable("study_progress", {
  accountId: text("account_id").notNull().references(() => accounts.id),
  nodeId: text("node_id").notNull(),
  releaseId: text("release_id").notNull(),
  status: text("status").notNull(),
  lastEventId: text("last_event_id").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [primaryKey({ columns: [table.accountId, table.releaseId, table.nodeId] })]);

export const reviewQueue = sqliteTable("review_queue", {
  accountId: text("account_id").notNull().references(() => accounts.id),
  nodeId: text("node_id").notNull(),
  releaseId: text("release_id").notNull(),
  mistakes: integer("mistakes").notNull(),
  dueAt: integer("due_at").notNull(),
  resolvedAt: integer("resolved_at"),
  lastEventId: text("last_event_id").notNull(),
}, (table) => [primaryKey({ columns: [table.accountId, table.releaseId, table.nodeId] })]);
