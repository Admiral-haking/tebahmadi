/** One-time editorial update. Run without --apply to review database matches first. */
import mongoose from 'mongoose';

const categories = {
  'natural-oils': {
    description: 'در این دسته روغن‌های طب احمدی برای کاربردهای متفاوت کنار هم قرار گرفته‌اند؛ از مراقبت از پوست و ساقه مو تا ماساژ بدن. روغن نارگیل، دانه به، ماساژ و دو حجم روغن تخم کدو را با توجه به حجم، ترکیبات اعلام‌شده و راهنمای هر محصول مقایسه کنید. روش مصرف و احتیاط هر روغن در صفحه همان محصول آمده است.',
    seoDescription: 'روغن‌های طبیعی طب احمدی را بر اساس کاربرد و حجم مقایسه کنید؛ روغن نارگیل، دانه به، ماساژ و روغن تخم کدو در دو حجم همراه با جزئیات محصول.',
  },
  'body-care': {
    description: 'دسته بهداشت و مراقبت بدن برای محصولاتی است که در روتین روزانه پوست بدن به کار می‌روند. پودر عرق‌گیر طب احمدی در بسته ۲۰ گرمی عرضه می‌شود. برای انتخاب آگاهانه، راهنمای استفاده و نکات احتیاط صفحه محصول را بخوانید و پیش از مصرف روی پوست حساس، سازگاری آن را بررسی کنید.',
    seoDescription: 'محصولات بهداشت بدن طب احمدی، از جمله پودر عرق‌گیر ۲۰ گرمی، با اطلاعات روش استفاده، بسته‌بندی و نکات احتیاط در فروشگاه.',
  },
  'skin-hair-care': {
    description: 'در این بخش محصولات مراقبت پوست، مو، ابرو و ناخن را می‌بینید. شامپو چهل گیاه و روغن‌های مو برای روتین مو، کرم‌های نور برای مراقبت پوست، و محصولات ابرو و ناخن برای کاربردهای اختصاصی عرضه شده‌اند. ویژگی و روش مصرف هر محصول متفاوت است؛ پیش از انتخاب، توضیحات، حجم یا وزن و مشخصات واریانت را در صفحه محصول بررسی کنید.',
    seoDescription: 'مراقبت پوست و مو در طب احمدی؛ شامپو و روغن مو، کرم‌های نور، محصولات ابرو و ناخن را با توضیح کاربرد و مشخصات هر کالا مقایسه کنید.',
  },
  'herbal-supplements': {
    description: 'در دسته مکمل‌های گیاهی، کپسول گیاهی آقایان طب احمدی در بسته‌های ۳ و ۱۰ عددی عرضه می‌شود. ترکیبات و هشدارهای مصرف را در صفحه محصول و روی بسته بررسی کنید. برای انتخاب و مصرف مکمل، به‌ویژه در صورت بیماری زمینه‌ای یا مصرف دارو، نظر پزشک یا داروساز را جویا شوید.',
    seoDescription: 'کپسول گیاهی آقایان طب احمدی در بسته‌های ۳ و ۱۰ عددی؛ اطلاعات ترکیبات، مشخصات بسته و نکات احتیاط را پیش از انتخاب ببینید.',
  },
  'eye-makeup': {
    description: 'ریمل گیاهی لوکس NOOR Mah و مداد چشم سرمه هفت‌مغز طب احمدی، دو انتخاب این دسته برای آرایش چشم و مژه هستند. بافت، ترکیبات معرفی‌شده و شیوه استفاده هر محصول را در صفحه خودش بررسی کنید. لوازم آرایش چشم را به اشتراک نگذارید و در صورت تحریک، استفاده را متوقف کنید.',
    seoDescription: 'ریمل گیاهی لوکس NOOR Mah و مداد چشم سرمه هفت‌مغز طب احمدی؛ مشخصات، ترکیبات معرفی‌شده و راهنمای استفاده را مقایسه کنید.',
  },
};

const brand = {
  slug: 'طب-احمدی',
  name: 'طب احمدی',
  description: 'محصولات طب احمدی در بخش‌های مراقبت پوست و مو، روغن‌های طبیعی، بهداشت بدن، آرایش چشم و مکمل‌های گیاهی عرضه می‌شوند. در صفحه هر کالا می‌توانید مشخصات واریانت، حجم یا وزن، ترکیبات اعلام‌شده و روش استفاده را جداگانه بررسی کنید. محصولات نور (NOOR) نیز در فهرست فروشگاه موجودند.',
  seoTitle: 'محصولات طب احمدی | مراقبت پوست، مو و روغن‌های طبیعی',
  seoDescription: 'محصولات طب احمدی را در دسته‌های پوست و مو، روغن‌های طبیعی، بهداشت بدن و آرایش چشم ببینید و مشخصات هر کالا را مقایسه کنید.',
};

if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');
await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
try {
  const db = mongoose.connection.db;
  const apply = process.argv.includes('--apply');
  for (const [path, content] of Object.entries(categories)) {
    const existing = await db.collection('categories').findOne({ path, isActive: true }, { projection: { _id: 1, description: 1, seoDescription: 1 } });
    if (!existing) throw new Error(`Active category missing: ${path}`);
    if (existing.description?.trim()) {
      console.log(`${path}: already has an introduction; skipped`);
      continue;
    }
    const updates = { description: content.description, seoDescription: content.seoDescription };
    if (apply) await db.collection('categories').updateOne({ _id: existing._id, description: { $in: [null, ''] } }, { $set: updates });
    console.log(`${path}: ${apply ? 'updated' : 'ready'}`);
  }
  const existingBrand = await db.collection('brand_pages').findOne({ slug: brand.slug });
  if (!existingBrand?.description?.trim()) {
    if (apply && existingBrand) await db.collection('brand_pages').updateOne({ _id: existingBrand._id }, { $set: brand });
    if (apply && !existingBrand) await db.collection('brand_pages').insertOne(brand);
    console.log(`brand: ${apply ? 'updated' : 'ready'}`);
  } else console.log('brand: already has an introduction; skipped');
} finally {
  await mongoose.disconnect();
}
