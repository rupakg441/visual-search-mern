import express from 'express';
import multer from 'multer';
import Product from '../models/Product.js';
import { getImageEmbedding } from '../utils/getEmbedding.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });
const EMBEDDING_DIMENSIONS = 512;
const DEFAULT_PAGE_SIZE = 12;
const MAX_PAGE_SIZE = 48;

function parsePositiveInteger(value, defaultValue) {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'string' || value.trim() === '') return null;

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function isVectorSearchUnavailable(error) {
  return typeof error?.message === 'string'
    && error.message.includes('Using $search and $vectorSearch aggregation stages requires additional configuration');
}

function cosineScore(left, right) {
  let dotProduct = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;

  for (let index = 0; index < EMBEDDING_DIMENSIONS; index++) {
    dotProduct += left[index] * right[index];
    leftMagnitude += left[index] ** 2;
    rightMagnitude += right[index] ** 2;
  }

  if (leftMagnitude === 0 || rightMagnitude === 0) return 0;
  return (dotProduct / Math.sqrt(leftMagnitude * rightMagnitude) + 1) / 2;
}

async function searchLocally(queryVector) {
  const products = await Product.find({ imageEmbedding: { $type: 'array' } })
    .select('productId title price imageUrl publicImageUrl productUrl imageEmbedding')
    .lean();

  return products
    .filter((product) => product.imageEmbedding.length === EMBEDDING_DIMENSIONS)
    .map((product) => ({
      _id: product._id,
      productId: product.productId,
      name: product.title,
      price: product.price,
      imageUrl: product.imageUrl,
      publicImageUrl: product.publicImageUrl,
      productUrl: product.productUrl,
      score: cosineScore(queryVector, product.imageEmbedding)
    }))
    .sort((left, right) => right.score - left.score)
    .slice(0, 10);
}

router.get('/', async (req, res) => {
  const page = parsePositiveInteger(req.query.page, 1);
  const limit = parsePositiveInteger(req.query.limit, DEFAULT_PAGE_SIZE);

  if (page === null || limit === null || limit > MAX_PAGE_SIZE) {
    return res.status(400).json({
      message: `page must be a positive integer and limit must be between 1 and ${MAX_PAGE_SIZE}`
    });
  }

  const skip = (page - 1) * limit;
  if (!Number.isSafeInteger(skip)) {
    return res.status(400).json({ message: 'page is too large' });
  }

  try {
    const [products, total] = await Promise.all([
      Product.find()
        .select('productId title price imageUrl productUrl inStock publicImageUrl')
        .sort({ productId: 1, _id: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Product.countDocuments()
    ]);

    res.json({
      products,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/visual-search', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'Please upload an image' });

    const blob = new Blob([req.file.buffer], { type: req.file.mimetype });
    const queryVector = await getImageEmbedding(blob);

    let matches;
    try {
      matches = await Product.aggregate([
        {
          $vectorSearch: {
            index: 'vector_index',
            path: 'imageEmbedding',
            queryVector,
            numCandidates: 100,
            limit: 10
          }
        },
        {
          $project: {
            productId: 1,
            name: '$title',
            price: 1,
            imageUrl: 1,
            publicImageUrl: 1,
            productUrl: 1,
            score: { $meta: 'vectorSearchScore' }
          }
        }
      ]);
    } catch (error) {
      if (!isVectorSearchUnavailable(error)) throw error;
      console.warn('MongoDB does not support $vectorSearch; using application-side cosine search.');
      matches = await searchLocally(queryVector);
    }

    res.json(matches);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
