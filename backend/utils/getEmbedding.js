import { pipeline, RawImage } from '@xenova/transformers';

let extractor = null;

async function getExtractor() {
  if (!extractor) {
    extractor = await pipeline('image-feature-extraction', 'Xenova/clip-vit-base-patch32');
  }
  return extractor;
}

export async function warmupEmbeddingModel() {
  await getExtractor();
}

export async function getImageEmbeddings(imageBlobs) {
  if (imageBlobs.length === 0) return [];

  const images = await Promise.all(imageBlobs.map((imageBlob) => RawImage.fromBlob(imageBlob)));

  const model = await getExtractor();
  const output = await model(images);
  const [batchSize, dimensions] = output.dims;
  if (batchSize !== images.length || dimensions !== 512) {
    throw new Error(`Unexpected image embedding dimensions: ${output.dims.join('x')}`);
  }

  return Array.from({ length: batchSize }, (_, index) => {
    const start = index * dimensions;
    return Array.from(output.data.subarray(start, start + dimensions));
  });
}

export async function getImageEmbedding(imageBlob) {
  const [embedding] = await getImageEmbeddings([imageBlob]);
  return embedding;
}
