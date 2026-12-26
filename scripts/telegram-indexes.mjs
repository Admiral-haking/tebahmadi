import { MongoClient } from "mongodb";
const uri=process.env.MONGO_URI?.trim();
if(!uri)throw Error("MONGO_URI is required");
const client=new MongoClient(uri);
try {
  await client.connect();
  const db=client.db();
  await Promise.all([
    db.collection("invoices").createIndex({updatedAt:1},{name:"telegram_invoice_updated"}),
    db.collection("telegram_outbox").createIndex({state:1,nextAt:1,eventAt:1}),
    db.collection("telegram_outbox").createIndex({orderId:1,state:1,eventAt:1}),
    db.collection("telegram_outbox").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_limits").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_updates").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_callbacks").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_shop_sessions").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_shop_sessions").createIndex({owner:1,chat:1,promptId:1}),
    db.collection("telegram_shop_links").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_audit").createIndex({expiresAt:1},{expireAfterSeconds:0}),
  ]);
} finally { await client.close(); }
