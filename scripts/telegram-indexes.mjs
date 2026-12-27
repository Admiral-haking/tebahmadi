import { MongoClient } from "mongodb";
const uri=process.env.MONGO_URI?.trim();
if(!uri)throw Error("MONGO_URI is required");
const client=new MongoClient(uri);
async function ensureOperationalIndex(db,collection,key,options) {
  const target=db.collection(collection);
  let existing=[];
  try {existing=await target.listIndexes().toArray();} catch(error) {if(error?.code!==26)throw error;}
  const same=existing.find(index=>JSON.stringify(index.key)===JSON.stringify(key)&&
    Boolean(index.sparse)===Boolean(options.sparse)&&!index.partialFilterExpression);
  if(same)return same.name;
  return target.createIndex(key,options);
}
try {
  await client.connect();
  const db=client.db();
  await Promise.all([
    ensureOperationalIndex(db,"invoices",{updatedAt:1},{name:"telegram_invoice_updated"}),
    ensureOperationalIndex(db,"invoices",{createdAt:-1},{name:"operations_invoice_created"}),
    ensureOperationalIndex(db,"invoices",{status:1,"progress.current":1,createdAt:-1},{name:"operations_invoice_progress"}),
    ensureOperationalIndex(db,"invoices",{"addressSnapshot.phone":1},{name:"operations_invoice_phone",sparse:true}),
    ensureOperationalIndex(db,"invoices",{"tapinShipment.barcode":1},{name:"operations_invoice_tracking",sparse:true}),
    ensureOperationalIndex(db,"invoices",{"tapinShipment.orderId":1,"tapinShipment.syncedAt":1},{name:"operations_tapin_sync"}),
    ensureOperationalIndex(db,"invoices",{"tapinShipment.status":1,"tapinShipment.statusChangedAt":1},{name:"operations_tapin_stalled"}),
    ensureOperationalIndex(db,"telegram_assignments",{user:1},{name:"operations_assignee"}),
    db.collection("telegram_outbox").createIndex({state:1,nextAt:1,eventAt:1}),
    db.collection("telegram_outbox").createIndex({orderId:1,state:1,eventAt:1}),
    db.collection("telegram_outbox").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_limits").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_updates").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_callbacks").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_customer_challenges").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_customer_links").createIndex({userId:1},{unique:true,name:"telegram_customer_user_unique"}),
    db.collection("telegram_customer_outbox").createIndex({state:1,nextAt:1,createdAt:1}),
    db.collection("telegram_customer_outbox").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_navigation").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_shop_sessions").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_shop_sessions").createIndex({owner:1,chat:1,promptId:1}),
    db.collection("telegram_shop_drafts").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_shop_drafts").createIndex({owner:1,chat:1,mode:1,updatedAt:-1}),
    db.collection("telegram_audit").createIndex({orderId:1,at:-1}),
    db.collection("telegram_shop_links").createIndex({expiresAt:1},{expireAfterSeconds:0}),
    db.collection("telegram_shop_links").createIndex({reference:1}),
    db.collection("telegram_shop_link_attribution").createIndex({reference:1},{unique:true}),
    db.collection("telegram_shop_link_attribution").createIndex({createdBy:1,createdAt:-1}),
    db.collection("telegram_audit").createIndex({expiresAt:1},{expireAfterSeconds:0}),
  ]);
} finally { await client.close(); }
