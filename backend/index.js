import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import dotenv from 'dotenv';
import productRoutes from './routes/productRoutes.js';
import { warmupEmbeddingModel } from './utils/getEmbedding.js';

dotenv.config();

// ── Startup guard ──────────────────────────────────────────────────────────
if (!process.env.MONGO_URI) {
  console.error('❌  MONGO_URI is not set. Please configure it in your environment variables.');
  process.exit(1);
}

// ── CORS ───────────────────────────────────────────────────────────────────
// Set ALLOWED_ORIGINS on Render as a comma-separated list, e.g.:
//   https://frontend-alpha-khaki-22.vercel.app,https://www.yourdomain.com
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(o => o.trim())
  : [];

const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, Postman, server-to-server)
    if (!origin) return callback(null, true);
    if (allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    callback(new Error(`CORS: origin "${origin}" is not allowed`));
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
};

const app = express();
app.use(cors(corsOptions)); // handles pre-flight OPTIONS automatically
app.use(express.json());

// ── Routes ─────────────────────────────────────────────────────────────────
app.use('/api/products', productRoutes);

// ── Health check ───────────────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// ── Bootstrap: connect DB + pre-warm model, then start listening ───────────
async function bootstrap() {
  console.log('🔌  Connecting to MongoDB…');
  await mongoose.connect(process.env.MONGO_URI);
  console.log('✅  Connected to MongoDB');

  console.log('🤖  Loading CLIP embedding model (may take a minute on first deploy)…');
  await warmupEmbeddingModel();
  console.log('✅  Embedding model ready');

  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => console.log(`🚀  Server running on port ${PORT}`));
}

bootstrap().catch((err) => {
  console.error('❌  Startup failed:', err.message);
  process.exit(1);
});
