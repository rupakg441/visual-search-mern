import mongoose from 'mongoose';

const productSchema = new mongoose.Schema({
  productId: { type: String, required: true },
  title: { type: String, required: true },
  price: { type: Number, required: true },
  imageUrl: { type: String, required: true },
  productUrl: String,
  attributes: mongoose.Schema.Types.Mixed,
  inStock: Boolean,
  localPath: String,
  publicImageUrl: String,
  imageEmbedding: {
    type: [Number],
    default: []
  }
});

export default mongoose.model('Product', productSchema, 'product_search');
