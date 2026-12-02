import {
  pgEnum,
  pgTable,
  uuid,
  text,
  boolean,
  integer,
  smallint,
  varchar,
  timestamp,
  jsonb,
  unique,
  index,
  foreignKey,
} from "drizzle-orm/pg-core";

// Enumerations matching supabase/migrations/20261201000100_init_roles_and_core_schema.sql
export const platformRoleEnum = pgEnum("platform_role", ["SUPER_ADMIN", "USER"]);
export const clientStatusEnum = pgEnum("client_status", ["ACTIVE", "INACTIVE"]);
export const membershipRoleEnum = pgEnum("membership_role", ["CLIENT_OPERATOR"]);
export const raffleStatusEnum = pgEnum("raffle_status", [
  "DRAFT",
  "PUBLISHED",
  "PAUSED",
  "FINISHED",
  "ARCHIVED",
]);
export const themeStatusEnum = pgEnum("theme_status", ["DRAFT", "PUBLISHED", "ARCHIVED"]);
export const ticketStatusEnum = pgEnum("ticket_status", ["AVAILABLE", "RESERVED", "PAID"]);
export const reservationStatusEnum = pgEnum("reservation_status", [
  "PENDING",
  "CONFIRMED",
  "EXPIRED",
  "CANCELLED",
]);
export const reservationItemStatusEnum = pgEnum("reservation_item_status", [
  "ACTIVE",
  "RELEASED",
  "PAID",
]);
export const paymentStatusEnum = pgEnum("payment_status", ["PENDING", "CONFIRMED", "REJECTED"]);
export const promoFormatEnum = pgEnum("promo_format", ["SQUARE_1080", "STORY_1080_1920"]);
export const assetKindEnum = pgEnum("asset_kind", [
  "PRIZE",
  "COVER",
  "REFERENCE",
  "LOGO",
  "PAYMENT_PROOF",
]);

export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey(),
  fullName: text("full_name").notNull(),
  platformRole: platformRoleEnum("platform_role").notNull().default("USER"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const clients = pgTable(
  "clients",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    status: clientStatusEnum("status").notNull().default("ACTIVE"),
    contactEmail: text("contact_email").notNull(),
    contactPhone: text("contact_phone"),
    notes: text("notes"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [index("idx_clients_status").on(t.status)],
);

export const clientMemberships = pgTable(
  "client_memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    role: membershipRoleEnum("role").notNull().default("CLIENT_OPERATOR"),
    isActive: boolean("is_active").notNull().default(true),
    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    unique("uq_client_memberships_client_user").on(t.clientId, t.userId),
    index("idx_client_memberships_user_active").on(t.userId, t.isActive),
    index("idx_client_memberships_client_active").on(t.clientId, t.isActive),
  ],
);

export const raffles = pgTable(
  "raffles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    prizeName: text("prize_name").notNull(),
    prizeDescription: text("prize_description").notNull().default(""),
    ticketPriceCop: integer("ticket_price_cop").notNull(),
    totalTickets: integer("total_tickets").notNull(),
    numberDigits: smallint("number_digits").notNull(),
    numberStart: integer("number_start").notNull().default(0),
    maxTicketsPerReservation: smallint("max_tickets_per_reservation").notNull().default(10),
    reservationTtlMinutes: integer("reservation_ttl_minutes").notNull().default(30),
    lotteryName: text("lottery_name").notNull(),
    drawAt: timestamp("draw_at", { withTimezone: true, mode: "date" }).notNull(),
    paymentInstructions: text("payment_instructions").notNull().default(""),
    legalTerms: text("legal_terms").notNull().default(""),
    legalAuthorizationRef: text("legal_authorization_ref").notNull().default(""),
    contactInfo: text("contact_info").notNull().default(""),
    status: raffleStatusEnum("status").notNull().default("DRAFT"),
    publishedThemeVersion: integer("published_theme_version"),
    publishedAt: timestamp("published_at", { withTimezone: true, mode: "date" }),
    finishedAt: timestamp("finished_at", { withTimezone: true, mode: "date" }),
    archivedAt: timestamp("archived_at", { withTimezone: true, mode: "date" }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    unique("uq_raffles_id_client").on(t.id, t.clientId),
    index("idx_raffles_client_status").on(t.clientId, t.status),
    index("idx_raffles_status").on(t.status),
  ],
);

export const raffleThemes = pgTable(
  "raffle_themes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    raffleId: uuid("raffle_id").notNull(),
    clientId: uuid("client_id").notNull(),
    version: integer("version").notNull(),
    status: themeStatusEnum("status").notNull().default("DRAFT"),
    templateKey: text("template_key").notNull(),
    configJson: jsonb("config_json").$type<Record<string, unknown>>().notNull(),
    promoConfigJson: jsonb("promo_config_json").$type<Record<string, unknown>>().notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    publishedAt: timestamp("published_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.raffleId, t.clientId],
      foreignColumns: [raffles.id, raffles.clientId],
      name: "fk_raffle_themes_raffle_client",
    }).onDelete("restrict"),
    unique("uq_raffle_themes_raffle_version").on(t.raffleId, t.version),
    index("idx_raffle_themes_client_raffle").on(t.clientId, t.raffleId),
  ],
);

export const raffleAssets = pgTable(
  "raffle_assets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    raffleId: uuid("raffle_id").notNull(),
    clientId: uuid("client_id").notNull(),
    bucket: text("bucket").notNull(),
    objectPath: text("object_path").notNull().unique(),
    assetKind: assetKindEnum("asset_kind").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.raffleId, t.clientId],
      foreignColumns: [raffles.id, raffles.clientId],
      name: "fk_raffle_assets_raffle_client",
    }).onDelete("restrict"),
    index("idx_raffle_assets_raffle_kind").on(t.raffleId, t.assetKind),
  ],
);

export const tickets = pgTable(
  "tickets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    raffleId: uuid("raffle_id").notNull(),
    clientId: uuid("client_id").notNull(),
    ticketNumber: varchar("ticket_number", { length: 8 }).notNull(),
    sortOrder: integer("sort_order").notNull(),
    status: ticketStatusEnum("status").notNull().default("AVAILABLE"),
    currentReservationId: uuid("current_reservation_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.raffleId, t.clientId],
      foreignColumns: [raffles.id, raffles.clientId],
      name: "fk_tickets_raffle_client",
    }).onDelete("restrict"),
    unique("uq_tickets_raffle_number").on(t.raffleId, t.ticketNumber),
    unique("uq_tickets_raffle_sort").on(t.raffleId, t.sortOrder),
    unique("uq_tickets_id_raffle_client").on(t.id, t.raffleId, t.clientId),
    index("idx_tickets_raffle_status_sort").on(t.raffleId, t.status, t.sortOrder),
  ],
);

export const buyers = pgTable(
  "buyers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    fullName: text("full_name").notNull(),
    phoneE164: text("phone_e164").notNull(),
    email: text("email"),
    privacyAcceptedAt: timestamp("privacy_accepted_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    anonymizedAt: timestamp("anonymized_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    unique("uq_buyers_id_client").on(t.id, t.clientId),
    unique("uq_buyers_client_phone").on(t.clientId, t.phoneE164),
    index("idx_buyers_client_id").on(t.clientId),
  ],
);

export const reservations = pgTable(
  "reservations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    raffleId: uuid("raffle_id").notNull(),
    clientId: uuid("client_id").notNull(),
    buyerId: uuid("buyer_id").notNull(),
    referenceCode: varchar("reference_code", { length: 20 }).notNull(),
    status: reservationStatusEnum("status").notNull().default("PENDING"),
    ticketCount: integer("ticket_count").notNull(),
    unitPriceCop: integer("unit_price_cop").notNull(),
    totalAmountCop: integer("total_amount_cop").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true, mode: "date" }),
    releasedAt: timestamp("released_at", { withTimezone: true, mode: "date" }),
    releaseReason: text("release_reason"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.raffleId, t.clientId],
      foreignColumns: [raffles.id, raffles.clientId],
      name: "fk_reservations_raffle_client",
    }).onDelete("restrict"),
    foreignKey({
      columns: [t.buyerId, t.clientId],
      foreignColumns: [buyers.id, buyers.clientId],
      name: "fk_reservations_buyer_client",
    }).onDelete("restrict"),
    unique("uq_reservations_raffle_idempotency").on(t.raffleId, t.idempotencyKey),
    unique("uq_reservations_raffle_reference").on(t.raffleId, t.referenceCode),
    unique("uq_reservations_id_raffle_client").on(t.id, t.raffleId, t.clientId),
    index("idx_reservations_raffle_status_expires").on(t.raffleId, t.status, t.expiresAt),
    index("idx_reservations_client_created").on(t.clientId, t.createdAt),
  ],
);

export const reservationItems = pgTable(
  "reservation_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reservationId: uuid("reservation_id").notNull(),
    ticketId: uuid("ticket_id").notNull(),
    raffleId: uuid("raffle_id").notNull(),
    clientId: uuid("client_id").notNull(),
    ticketNumber: varchar("ticket_number", { length: 8 }).notNull(),
    unitPriceCop: integer("unit_price_cop").notNull(),
    status: reservationItemStatusEnum("status").notNull().default("ACTIVE"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.reservationId, t.raffleId, t.clientId],
      foreignColumns: [reservations.id, reservations.raffleId, reservations.clientId],
      name: "fk_reservation_items_reservation",
    }).onDelete("restrict"),
    foreignKey({
      columns: [t.ticketId, t.raffleId, t.clientId],
      foreignColumns: [tickets.id, tickets.raffleId, tickets.clientId],
      name: "fk_reservation_items_ticket",
    }).onDelete("restrict"),
    unique("uq_reservation_items_res_ticket").on(t.reservationId, t.ticketId),
    index("idx_reservation_items_reservation").on(t.reservationId),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reservationId: uuid("reservation_id").notNull(),
    raffleId: uuid("raffle_id").notNull(),
    clientId: uuid("client_id").notNull(),
    amountCop: integer("amount_cop").notNull(),
    status: paymentStatusEnum("status").notNull().default("PENDING"),
    paymentMethodLabel: text("payment_method_label"),
    proofObjectPath: text("proof_object_path"),
    reviewedBy: uuid("reviewed_by").references(() => profiles.id, { onDelete: "restrict" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: "date" }),
    rejectionReason: text("rejection_reason"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.reservationId, t.raffleId, t.clientId],
      foreignColumns: [reservations.id, reservations.raffleId, reservations.clientId],
      name: "fk_payments_reservation",
    }).onDelete("restrict"),
    index("idx_payments_raffle_status").on(t.raffleId, t.status),
    index("idx_payments_client_created").on(t.clientId, t.createdAt),
  ],
);

export const promoAssets = pgTable(
  "promo_assets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    raffleId: uuid("raffle_id").notNull(),
    clientId: uuid("client_id").notNull(),
    themeVersion: integer("theme_version").notNull(),
    format: promoFormatEnum("format").notNull(),
    contentHash: text("content_hash").notNull(),
    storageBucket: text("storage_bucket").notNull().default("promotions"),
    storagePath: text("storage_path").notNull().unique(),
    generatedBy: uuid("generated_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.raffleId, t.clientId],
      foreignColumns: [raffles.id, raffles.clientId],
      name: "fk_promo_assets_raffle_client",
    }).onDelete("restrict"),
    unique("uq_promo_assets_dedup").on(t.raffleId, t.themeVersion, t.format, t.contentHash),
  ],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    correlationId: text("correlation_id").notNull(),
    actorUserId: uuid("actor_user_id").references(() => profiles.id, { onDelete: "restrict" }),
    actorRole: text("actor_role").notNull(),
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "restrict" }),
    raffleId: uuid("raffle_id").references(() => raffles.id, { onDelete: "restrict" }),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    action: text("action").notNull(),
    previousState: jsonb("previous_state").$type<Record<string, unknown> | null>(),
    newState: jsonb("new_state").$type<Record<string, unknown> | null>(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_audit_logs_created").on(t.createdAt),
    index("idx_audit_logs_client_created").on(t.clientId, t.createdAt),
    index("idx_audit_logs_entity").on(t.entityType, t.entityId),
  ],
);

export const rateLimitBuckets = pgTable(
  "rate_limit_buckets",
  {
    bucketKey: text("bucket_key").primaryKey(),
    hitCount: integer("hit_count").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true, mode: "date" }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
  },
  (t) => [index("idx_rate_limit_buckets_expires").on(t.expiresAt)],
);
