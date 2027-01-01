import type { Prisma } from "@prisma/client";

/** RailWatch keeps one person's plans, so the workspace and its connections are single rows with this id. */
export const WORKSPACE_ID = "workspace";
/** Serializes changes to the plans until the transaction ends. It works before the first row exists, unlike a row lock. */
export async function lockWorkspace(tx: Pick<Prisma.TransactionClient, "$executeRaw">) { await tx.$executeRaw`SELECT pg_advisory_xact_lock(726149, 2)`; }
/** Holds off changes while several reads have to agree. */
export async function lockWorkspaceForReading(tx: Pick<Prisma.TransactionClient, "$executeRaw">) { await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(726149, 2)`; }
