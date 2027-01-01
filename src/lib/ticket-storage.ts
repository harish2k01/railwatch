import type { Prisma, PrismaClient } from "@prisma/client";
import { decryptBytes, encryptBytes } from "./crypto";

type Db = PrismaClient | Prisma.TransactionClient;
/** Ticket original stored for one account. */
export type StoredTicket = { name: string; type: string; size: number; bytes: Buffer };

/** Decrypts a stored row's raw encrypted bytes. */
export const ticketBytes = (row: { payloadBytes: Uint8Array }) => decryptBytes(row.payloadBytes);
/** Encrypts an original ahead of storing it (CPU work that shouldn't run while the account row is locked). */
export const sealTicket = (bytes: Buffer) => encryptBytes(bytes);

/** Storage for ticket originals; the database is the only backend today. */
export const ticketStorage = {
  /** Returns the original and its metadata, or null when the account has no such file. */
  async get(db: Db, id: string): Promise<StoredTicket | null> {
    const row = await db.railFile.findUnique({ where: { id }, select: { name: true, type: true, size: true, payloadBytes: true } });
    return row ? { name: row.name, type: row.type, size: row.size, bytes: ticketBytes(row) } : null;
  },
  /** Stores a new original as encrypted raw bytes. Pass `encrypted` (from sealTicket) to keep the encryption outside a transaction. */
  async put(db: Db, id: string, file: { name: string; type: string; bytes: Buffer; encrypted?: ReturnType<typeof encryptBytes> }) {
    await db.railFile.create({ data: { id, name: file.name, type: file.type, size: file.bytes.length, payloadBytes: file.encrypted ?? encryptBytes(file.bytes) } });
  },
  /** Removes an original. */
  async delete(db: Db, id: string) {
    await db.railFile.deleteMany({ where: { id } });
  },
  /** Total stored bytes for the account (plaintext sizes, used for the quota). */
  async usage(db: Db, ) {
    return (await db.railFile.aggregate({ where: {}, _sum: { size: true } }))._sum.size ?? 0;
  },
};
