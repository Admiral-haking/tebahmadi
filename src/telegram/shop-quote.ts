import { connectMongoose } from '@/lib/mongoose';
import { supportsMongoTransactions } from '@/lib/mongo';
import { TransportModel } from '@/orders/models/Transport';
import { previewInvoice } from '@/orders/services/invoiceService';
import { isCityInProvince, PROVINCE_NAMES } from '@/utils/location';
import { campaignSelectionContext } from '@/features/cart/campaign-selection';
import { linkedCustomerId } from './customer-link';
import { normalizePersianText } from '@/lib/format';
import UserModel from '@/models/User';
import type { ShopSelection } from './shop-domain';

export function parseShopDestination(value:string) {
  const parts=normalizePersianText(value).split(/[،,]/).map(s=>s.trim());
  if(parts.length!==2||!PROVINCE_NAMES.includes(parts[0])||!isCityInProvince(parts[1],parts[0]))return null;
  return {state:parts[0],city:parts[1]};
}

export async function shopCarriers() {
  await connectMongoose();
  return (await TransportModel.find({isActive:true}).select('name').sort({name:1}).lean())
    .map(c=>({id:String(c._id),name:c.name}));
}

// Preview only. Checkout revalidates prices, availability, address and rewards.
export async function quoteTelegramShop(lines:ShopSelection[],destination:{state:string;city:string},
  carrierId:string,telegramId:string,mode:'operator'|'customer',selected:string[]) {
  await connectMongoose();
  const db=(await connectMongoose()).connection.db!;
  const linked=mode==='customer'?await linkedCustomerId(db,telegramId):null;
  const account=linked&&await UserModel.exists({_id:linked})?linked:null;
  const quote=await previewInvoice({
    lines:lines.map(l=>({productId:l.productId,variantId:l.variantId,qty:l.qty,requestedQty:l.qty})),
    transportId:carrierId,address:{fname:'',lname:'',phone:'',...destination},
    userId:account??undefined,guestCampaign:!account,shippingPaymentMethod:'online',
    ...(process.env.CAMPAIGN_CHECKOUT==='1'&&supportsMongoTransactions()?{campaignRequest:{selected}}:{}),
  });
  return {subtotal:quote.subtotal,discount:quote.discountTotal,shipping:quote.shippingTotal,
    total:quote.grandTotal,options:quote.campaign?.options??[],gifts:quote.campaign?.summary.gifts??[],
    context:campaignSelectionContext(quote.campaign?.summary),
    requirements:quote.campaign?.summary.selectionRequirements??[]};
}
