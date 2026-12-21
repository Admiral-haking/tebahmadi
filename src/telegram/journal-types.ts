import type { ObjectId } from "mongodb";
import type { EventKind } from "./order";

// The update driver requires an array type for $push. Existing invoices may
// lack the field until their first event is recorded.
export type TelegramInvoiceRow = {
  _id:ObjectId;
  telegramEvents:Array<{id:string;kind:EventKind;at:Date;amount?:number}>;
  status:string;
  updatedAt:Date;
  refundedAt:Date;
  refundStockManagedSeparately:boolean;
  zibalRefundLock:string;
};
