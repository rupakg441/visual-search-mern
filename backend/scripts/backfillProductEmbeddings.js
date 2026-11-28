import 'dotenv/config';
import mongoose from 'mongoose';
import { getImageEmbeddings } from '../utils/getEmbedding.js';

const DATABASE_NAME = 'visual_search_mern';
const COLLECTION_NAME = 'product_search';
const IMAGE_HOST = 'cdn.diamondforest.com';
const BATCH_SIZE = 8;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const EMBEDDING_DIMENSIONS = 512;

async function fetchImage(imageUrl) {
  const url = new URL(imageUrl);
  if (url.protocol !== 'https:' || url.hostname !== IMAGE_HOST) {
    throw new Error(`Unsupported image URL host or protocol: ${url.hostname}`);
  }

  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) {
    throw new Error(`Image fetch failed with HTTP ${response.status}`);
  }

  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) {
    throw new Error(`Image exceeds the ${MAX_IMAGE_BYTES}-byte limit`);
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new Error(`Image exceeds the ${MAX_IMAGE_BYTES}-byte limit`);
  }

  return new Blob([bytes], {
    type: response.headers.get('content-type')?.split(';')[0] || 'application/octet-stream'
  });
}

async function main() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not configured');
  }

  await mongoose.connect(process.env.MONGO_URI);
  const collection = mongoose.connection.useDb(DATABASE_NAME).collection(COLLECTION_NAME);
  const documents = await collection.find({}, { projection: { _id: 1, imageUrl: 1 } }).toArray();
  console.log(`Generating embeddings for ${documents.length} documents in ${DATABASE_NAME}.${COLLECTION_NAME}`);

  for (let offset = 0; offset < documents.length; offset += BATCH_SIZE) {
    const batch = documents.slice(offset, offset + BATCH_SIZE);
    const imageBlobs = await Promise.all(batch.map((document) => {
      if (typeof document.imageUrl !== 'string' || document.imageUrl.length === 0) {
        throw new Error(`Document ${document._id} has no imageUrl`);
      }
      return fetchImage(document.imageUrl);
    }));
    const embeddings = await getImageEmbeddings(imageBlobs);

    if (embeddings.length !== batch.length || embeddings.some((embedding) =>
      embedding.length !== EMBEDDING_DIMENSIONS || embedding.some((value) => !Number.isFinite(value))
    )) {
      throw new Error(`Invalid embedding output for batch starting at document ${offset + 1}`);
    }

    await collection.bulkWrite(batch.map((document, index) => ({
      updateOne: {
        filter: { _id: document._id },
        update: { $set: { imageEmbedding: embeddings[index] } }
      }
    })));

    console.log(`Updated ${Math.min(offset + batch.length, documents.length)} / ${documents.length}`);
  }

  const total = await collection.countDocuments();
  const correctlyEmbedded = await collection.countDocuments({
    imageEmbedding: { $type: 'array', $size: EMBEDDING_DIMENSIONS }
  });
  if (correctlyEmbedded !== total) {
    throw new Error(`Verification failed: ${correctlyEmbedded} of ${total} documents have 512-dimensional embeddings`);
  }
  console.log(`Verified 512-dimensional embeddings on all ${total} documents`);
}

main()
  .catch((error) => {
    console.error('Embedding backfill failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
