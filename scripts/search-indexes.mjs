import { MongoClient } from 'mongodb';
import { pathToFileURL } from 'node:url';

const indexes = [
  { collection: 'blog_posts', fields: ['title', 'excerpt', 'content'] },
  { collection: 'products', fields: ['searchableText'] },
];

// MongoDB permits one text index per collection. Leave existing indexes intact.
export async function ensureSearchIndexes(db) {
  const results = [];
  for (const spec of indexes) {
    const collection = db.collection(spec.collection);
    let existing;
    try { existing = await collection.listIndexes().toArray(); }
    catch (error) {
      if (error?.code !== 26) throw error;
      existing = [];
    }
    const text = existing.find(index => Object.values(index.key).includes('text'));
    if (text) {
      const keys = Object.keys(text.key);
      const textPosition = keys.findIndex(key => text.key[key] === 'text');
      if (textPosition !== 0 || text.partialFilterExpression || text.sparse ||
          !spec.fields.every(field => Object.hasOwn(text.weights ?? {}, field)))
        throw Error('SEARCH_INDEX_REVIEW_REQUIRED: ' + spec.collection);
      results.push({ collection: spec.collection, status: 'existing' });
    } else {
      await collection.createIndex(Object.fromEntries(spec.fields.map(field => [field, 'text'])));
      results.push({ collection: spec.collection, status: 'created' });
    }
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.MONGO_URI) throw Error('MONGO_URI required');
  const client = new MongoClient(process.env.MONGO_URI);
  try { await client.connect(); console.log(await ensureSearchIndexes(client.db())); }
  finally { await client.close(); }
}
