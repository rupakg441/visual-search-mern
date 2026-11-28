/**
 * migrateLocalToAtlas.js
 *
 * Copies all documents from local MongoDB → Atlas MongoDB.
 * - Skips documents that already exist in Atlas (by _id)
 * - Deletes broken Atlas documents that have no productId
 * - Preserves all BSON types including imageEmbedding arrays
 *
 * Usage:
 *   node backend/scripts/migrateLocalToAtlas.js
 *
 * Env vars required (set in backend/.env or inline):
 *   LOCAL_URI  — local MongoDB  (default: mongodb://127.0.0.1:27017/visual_search_mern)
 *   ATLAS_URI  — Atlas MongoDB  (required)
 */

import 'dotenv/config';
import mongoose from 'mongoose';

const LOCAL_URI  = process.env.LOCAL_URI  || 'mongodb://127.0.0.1:27017/visual_search_mern';
const ATLAS_URI  = process.env.ATLAS_URI;
const DB_NAME    = 'visual_search_mern';
const COLLECTION = 'product_search';
const BATCH_SIZE = 100;

if (!ATLAS_URI) {
  console.error('❌  ATLAS_URI env variable is required.');
  console.error('    Example: ATLAS_URI="mongodb+srv://user:pass@cluster.mongodb.net/visual_search_mern" node backend/scripts/migrateLocalToAtlas.js');
  process.exit(1);
}

async function run() {
  // ── 1. Connect to both databases ──────────────────────────────────────────
  console.log('🔌  Connecting to local MongoDB …');
  const localConn = await mongoose.createConnection(LOCAL_URI).asPromise();
  const localCol  = localConn.useDb(DB_NAME).collection(COLLECTION);

  console.log('🔌  Connecting to Atlas …');
  const atlasConn = await mongoose.createConnection(ATLAS_URI).asPromise();
  const atlasCol  = atlasConn.useDb(DB_NAME).collection(COLLECTION);

  // ── 2. Delete broken Atlas docs (only _id, no productId) ─────────────────
  const { deletedCount } = await atlasCol.deleteMany({ productId: { $exists: false } });
  if (deletedCount > 0) {
    console.log(`🗑   Removed ${deletedCount} broken Atlas document(s) that had no productId.`);
  }

  // ── 3. Count source documents ──────────────────────────────────────────────
  const total = await localCol.countDocuments();
  console.log(`📦  Found ${total} documents in local MongoDB.`);

  if (total === 0) {
    console.log('⚠️   Nothing to migrate.');
    return;
  }

  // ── 4. Batch-insert into Atlas (skip existing by _id) ─────────────────────
  let inserted = 0;
  let skipped  = 0;
  let offset   = 0;

  while (offset < total) {
    const batch = await localCol
      .find({})
      .skip(offset)
      .limit(BATCH_SIZE)
      .toArray();

    if (batch.length === 0) break;

    // Build ordered bulk ops: insertIfNotExists via upsert with $setOnInsert
    const ops = batch.map(doc => ({
      updateOne: {
        filter: { _id: doc._id },
        update: { $setOnInsert: doc },
        upsert: true
      }
    }));

    const result = await atlasCol.bulkWrite(ops, { ordered: false });
    inserted += result.upsertedCount;
    skipped  += batch.length - result.upsertedCount;

    offset += batch.length;
    console.log(`   ✅  Processed ${Math.min(offset, total)} / ${total}  (inserted: ${inserted}, skipped already-existing: ${skipped})`);
  }

  // ── 5. Verify ──────────────────────────────────────────────────────────────
  const atlasTotal = await atlasCol.countDocuments();
  console.log(`\n🎉  Migration complete!`);
  console.log(`    Local documents : ${total}`);
  console.log(`    Atlas documents : ${atlasTotal}`);
  console.log(`    Inserted        : ${inserted}`);
  console.log(`    Already existed : ${skipped}`);

  await localConn.close();
  await atlasConn.close();
}

run().catch(err => {
  console.error('❌  Migration failed:', err.message);
  process.exit(1);
});
