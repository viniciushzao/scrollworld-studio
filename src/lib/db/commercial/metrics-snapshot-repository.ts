/**
 * Commercial Metrics Snapshot Repository Operations
 */

import * as crypto from "node:crypto";
import { prisma, isDatabaseConfigured } from "../prisma";
import {
  DBCommercialSnapshot,
  memorySnapshots,
  nextCommercialSeq,
} from "./types-and-memory";

export async function saveSnapshotOp(data: {
  ttvMinutes: number;
  freeToPaidRate: number;
  winRate: number;
  newMrrUsd: number;
  acvUsd: number;
  cacUsd: number;
  ltvCacRatio: number;
  fixedToolsCostUsd?: number;
}): Promise<DBCommercialSnapshot> {
  const snapshotId = `snap_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
  const now = new Date();
  const record: DBCommercialSnapshot & { _seq?: number } = {
    id: snapshotId,
    ttvMinutes: Number(data.ttvMinutes) || 0,
    freeToPaidRate: Number(data.freeToPaidRate) || 0,
    winRate: Number(data.winRate) || 0,
    newMrrUsd: Number(data.newMrrUsd) || 0,
    acvUsd: Number(data.acvUsd) || 0,
    cacUsd: Number(data.cacUsd) || 0,
    ltvCacRatio: Number(data.ltvCacRatio) || 0,
    fixedToolsCostUsd: Number(data.fixedToolsCostUsd) || 0,
    updatedAt: now,
    _seq: nextCommercialSeq(),
  };

  if (isDatabaseConfigured()) {
    try {
      const created = await prisma.commercialMetricsSnapshot.create({
        data: {
          id: record.id,
          ttvMinutes: record.ttvMinutes,
          freeToPaidRate: record.freeToPaidRate,
          winRate: record.winRate,
          newMrrUsd: record.newMrrUsd,
          acvUsd: record.acvUsd,
          cacUsd: record.cacUsd,
          ltvCacRatio: record.ltvCacRatio,
          fixedToolsCostUsd: record.fixedToolsCostUsd,
        },
      });
      return {
        id: created.id,
        ttvMinutes: Number(created.ttvMinutes),
        freeToPaidRate: Number(created.freeToPaidRate),
        winRate: Number(created.winRate),
        newMrrUsd: Number(created.newMrrUsd),
        acvUsd: Number(created.acvUsd),
        cacUsd: Number(created.cacUsd),
        ltvCacRatio: Number(created.ltvCacRatio),
        fixedToolsCostUsd: Number(created.fixedToolsCostUsd),
        updatedAt: created.updatedAt,
      };
    } catch {}
  }

  memorySnapshots.set(snapshotId, record);
  return record;
}

export async function getLatestSnapshotOp(): Promise<DBCommercialSnapshot | null> {
  if (isDatabaseConfigured()) {
    try {
      const snap = await prisma.commercialMetricsSnapshot.findFirst({
        orderBy: { updatedAt: "desc" },
      });
      if (snap) {
        return {
          id: snap.id,
          ttvMinutes: Number(snap.ttvMinutes),
          freeToPaidRate: Number(snap.freeToPaidRate),
          winRate: Number(snap.winRate),
          newMrrUsd: Number(snap.newMrrUsd),
          acvUsd: Number(snap.acvUsd),
          cacUsd: Number(snap.cacUsd),
          ltvCacRatio: Number(snap.ltvCacRatio),
          fixedToolsCostUsd: Number(snap.fixedToolsCostUsd),
          updatedAt: snap.updatedAt,
        };
      }
    } catch {}
  }

  const list = Array.from(memorySnapshots.values()).sort((a, b) => {
    const timeDiff = b.updatedAt.getTime() - a.updatedAt.getTime();
    if (timeDiff !== 0) return timeDiff;
    return (b._seq || 0) - (a._seq || 0);
  });
  return list[0] || null;
}
