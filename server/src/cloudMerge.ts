import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const timestamp = z.number().int().positive().safe();
const record = z.object({
  id: z.string().min(1).optional(),
  updatedAt: timestamp.optional(),
}).passthrough();
const deletion = z.object({ id: z.string().min(1), updatedAt: timestamp });

export const cloudDataSchema = z.object({
  settings: z.object({}).passthrough().optional(),
  settingsUpdatedAt: timestamp.optional(),
  expenses: z.array(record).optional(),
  incomes: z.array(record).optional(),
  exceptions: z.array(record).optional(),
  deletedRecords: z.object({
    expenses: z.array(deletion).optional(),
    incomes: z.array(deletion).optional(),
    exceptions: z.array(deletion).optional(),
  }).optional(),
}).passthrough();

type CloudData = z.infer<typeof cloudDataSchema>;
type CloudRecord = z.infer<typeof record>;
type Deletion = z.infer<typeof deletion>;

function mergeRecords(cloud: CloudRecord[], uploaded: CloudRecord[], deletions: Deletion[]) {
  const records = new Map<string, CloudRecord>();
  const removed = new Map<string, Deletion>();
  for (const entry of deletions) {
    if (entry.updatedAt > (removed.get(entry.id)?.updatedAt ?? 0)) {
      removed.set(entry.id, entry);
    }
  }
  for (const entry of [...cloud, ...uploaded]) {
    // Preserve legacy rows without IDs and deduplicate identical copies.
    const key = entry.id?.trim() ? `id:${entry.id}` : `legacy:${JSON.stringify(entry)}`;
    const updatedAt = entry.updatedAt ?? 0;
    const deletion = entry.id ? removed.get(entry.id) : undefined;
    if (deletion && deletion.updatedAt >= updatedAt) continue;
    const previous = records.get(key);
    if (!previous || updatedAt > (previous.updatedAt ?? 0)) records.set(key, entry);
  }
  // Persist IDs for legacy rows before returning the merged data to clients.
  const saved = [...records.values()].map((entry) => entry.id?.trim()
    ? entry
    : { ...entry, id: randomUUID() });
  return { records: saved, deletions: [...removed.values()] };
}

export function mergeCloudData(cloud: CloudData, uploaded: CloudData): CloudData {
  const merged = { ...cloud, ...uploaded };
  const deletedRecords: NonNullable<CloudData['deletedRecords']> = {};
  for (const list of ['expenses', 'incomes', 'exceptions'] as const) {
    const result = mergeRecords(cloud[list] ?? [], uploaded[list] ?? [], [
      ...(cloud.deletedRecords?.[list] ?? []),
      ...(uploaded.deletedRecords?.[list] ?? []),
    ]);
    merged[list] = result.records;
    if (result.deletions.length) deletedRecords[list] = result.deletions;
  }
  merged.deletedRecords = deletedRecords;

  const keepSettings = cloud.settings && (!uploaded.settings ||
    (cloud.settingsUpdatedAt ?? 0) >= (uploaded.settingsUpdatedAt ?? 0));
  const { settings, settingsUpdatedAt } = keepSettings ? cloud : uploaded;
  merged.settings = settings;
  merged.settingsUpdatedAt = settingsUpdatedAt;
  return merged;
}
