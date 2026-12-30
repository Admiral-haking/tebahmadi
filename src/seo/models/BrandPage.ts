import mongoose, { Schema } from 'mongoose';

export type BrandPage = {
  slug: string;
  name: string;
  description?: string;
  seoTitle?: string;
  seoDescription?: string;
  imageId?: string;
  updatedAt?: Date;
};

const schema = new Schema<BrandPage>({
  slug: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  description: String,
  seoTitle: String,
  seoDescription: String,
  imageId: String,
}, { timestamps: true });

export const BrandPageModel =
  (mongoose.models.BrandPage as mongoose.Model<BrandPage>) ||
  mongoose.model<BrandPage>('BrandPage', schema, 'brand_pages');
