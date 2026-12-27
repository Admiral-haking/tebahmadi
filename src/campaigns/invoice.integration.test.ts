import { it, expect, vi } from "vitest";
import mongoose, { Types } from "mongoose";
import { randomUUID } from "node:crypto";
import { blank, newRule } from "./templates";
import { provisionIndexes, poolSchema } from "./ledger";
import {
  assertPayableReservation,
  reconcileOrder,
  recordRefund,
} from "./reconcile";
const gatewayFixture=vi.hoisted(()=>({timeoutOnce:false}));
vi.mock("@/payments/snapppayAdapter", () => ({
  getSnappPayClient: () => ({
    cancelPayment: async () => ({
      ok: true,
      transactionId: "canceled",
      raw: { result: "ok" },
    }),
  }),
}));
vi.mock("@/payments/zibalAdapter", () => ({
  getZibalClient: () => ({
    verifyPayment: async ({ trackId }: { trackId: string }) => {
      if(gatewayFixture.timeoutOnce){gatewayFixture.timeoutOnce=false;throw new Error('gateway_timeout');}
      return ({
      ok: true,
      code: 100,
      amountRial: trackId === "bad" ? 1 : 8500,
      refId: trackId,
      raw: { fixture: true },
      });
    },
  }),
}));
vi.mock("@/lib/sms", () => ({
  sendOrderConfirmationSms: async () => {},
  sendShipmentTrackingSms: async () => {},
}));
vi.mock("@/sync/service-stock", () => ({ syncServiceStock: async () => {} }));
vi.mock("@/holoo/services/sync-invoice", () => ({
  scheduleHolooInvoiceSync: () => {},
  scheduleHolooReturnSync: () => {},
}));
vi.mock("@/holoo/services/auto-sync-sweep", () => ({}));
it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")(
  "quotes and saves actual invoices, rolls back stale quotes, settles and cancels once",
  async () => {
    vi.stubEnv("DISABLE_BACKGROUND_JOBS", "1");
    vi.stubEnv("CAMPAIGN_CHECKOUT", "1");
    const id = () => new Types.ObjectId();
    const dbName = "invoice_" + id();
    vi.stubEnv(
      "MONGO_URI",
      "mongodb://127.0.0.1:27862/" + dbName + "?replicaSet=campaignDev",
    );
    try {
      const { connectMongoose } = await import("@/lib/mongoose");
      await connectMongoose();
      const { previewInvoice, createInvoice, updateInvoiceStatus } =
        await import("@/orders/services/invoiceService");
      const Product = (await import("@/catalog/models/Product")).default;
      const { TransportModel } = await import("@/orders/models/Transport");
      const db = mongoose.connection.db!;
      await provisionIndexes(db);
      const productId = id(),
        variantId = id(),
        carrier = id(),
        user = id();
      await Product.collection.insertOne({
        _id: productId,
        slug: "test",
        title: "آزمون",
        productTypeId: id(),
        typeVersion: 1,
        status: "active",
        variants: [
          {
            _id: variantId,
            sku: "TEST",
            price: { model: "fixed", amount: 1000 },
            active: true,
            inventory: { trackingUnit: "unit", quantity: 4 },
          },
        ],
      });
      await TransportModel.collection.insertOne({
        _id: carrier,
        name: "آزمون",
        isActive: true,
        pricingRows: [
          {
            basePrice: 100,
            baseWeightLimit: 1000,
            baseWeightUnit: "g",
            overageStepPrice: 0,
            overageStepWeight: 1,
            overageStepUnit: "g",
          },
        ],
      });
      const pool = poolSchema.parse({
        _id: "example_1",
        version: 1,
        enabled: true,
        timeoutMs: 10000,
        remaining: 1000,
        held: 0,
        consumed: 0,
        stock: {},
        checkout: {
          refund: "proportional",
          priority: 1,
          coupons: "exclude",
          limit: null,
          actor: "test",
          updated: new Date(),
        },
        data: {
          ...blank,
          slug: "example",
          title: "نمونه",
          headline: "تست",
          start: "2001-01-01T00:00:00Z",
          end: "2099-01-01T00:00:00Z",
          freight: 50,
          prices: [{ id: "p", sku: "TEST", price: 900, name: "آزمون" }],
          groups: [
            {
              id: "g",
              title: "انتخاب",
              policy: "choice",
              limit: 1,
              lock: false,
              rules: [
                {
                  ...newRule("discount"),
                  title: "تخفیف",
                  action: "fixed",
                  amount: 100,
                },
              ],
            },
          ],
        },
      });
      const pools = db.collection<typeof pool>("campaign_pools");
      await pools.insertOne(pool);
      const input = {
        userId: String(user),
        transportId: String(carrier),
        lines: [
          {
            productId: String(productId),
            variantId: String(variantId),
            qty: 1,
          },
        ],
        address: { fname: "آزمون", lname: "محلی", phone: "00000000000" },
        campaignRequest: { selected: ["discount"] },
        checkoutAttemptKey: randomUUID(),
      };
      const { quoteTelegramShop }=await import('@/telegram/shop-quote');
      const telegramQuote=await quoteTelegramShop(input.lines.map(l=>({...l,qty:l.qty})),
        {state:'تهران',city:'تهران'},String(carrier),'123','operator',[]);
      expect(telegramQuote).toMatchObject({subtotal:1000,shipping:100,total:1100});
      const quote = await previewInvoice(input);
      expect(quote.grandTotal).toBe(850);
      await expect(createInvoice(input)).rejects.toThrow("CAMPAIGN_CHANGED");
      expect(await db.collection("campaign_ledger").countDocuments()).toBe(0);
      const confirmed = {
        ...input,
        campaignRequest: {
          ...input.campaignRequest,
          expected: quote.campaign!.summary.token,
        },
      };
      const simultaneous = await Promise.all(Array.from({ length: 3 }, () => createInvoice(confirmed)));
      expect(new Set(simultaneous.map(row => String(row._id))).size).toBe(1);
      const invoice = simultaneous[0];
      expect(invoice.grandTotal).toBe(850);
      expect((await db.collection("invoices").findOne({ _id: invoice._id }))?.refundPolicySnapshot)
        .toEqual({ version: 0, method: "manual" });
      expect(String((await createInvoice(confirmed))._id)).toBe(
        String(invoice._id),
      );
      expect(await pools.findOne({ _id: pool._id })).toMatchObject({
        held: 250,
        remaining: 750,
      });
      await pools.updateOne({_id:pool._id},{$set:{"checkout.dailyBudget":250}});
      expect((await previewInvoice(input)).campaign).toBeNull();
      await pools.updateOne({_id:pool._id},{$unset:{"checkout.dailyBudget":""},$set:{"data.groups.0.lock":true}});
      const locked=await previewInvoice({...input,campaignRequest:{selected:[]}});
      expect(locked.campaign?.options[0]).toMatchObject({confirmed:true,locked:true});
      await pools.updateOne({_id:pool._id},{$set:{"data.groups.0.lock":false}});
      const client = mongoose.connection.getClient();
      const order = String(invoice._id);
      expect(await reconcileOrder(client, pool._id, order)).toBe("review");
      vi.stubEnv("ZIBAL_MERCHANT", "local-fixture");
      const { verifyAndFinalize } = await import("@/payments/paymentService");
      const payment = async (invoiceId: Types.ObjectId, authority: string) => {
        const tx = await db.collection("payment_transactions").insertOne({
          invoiceId,
          authority,
          gateway: "zibal",
          callbackURL: "http://localhost",
          status: "requested",
          userId: user,
          amount: 850,
        });
        return {
          transactionId: String(tx.insertedId),
          invoiceId: String(invoiceId),
          authority,
        };
      };
      await assertPayableReservation(
        client,
        pool._id,
        order,
        String(user),
        850,
        1,
      );
      await expect(
        assertPayableReservation(client, pool._id, order, String(user), 851, 1),
      ).rejects.toThrow("CAMPAIGN_CHANGED");
      const callback = await payment(invoice._id, "ok");
      await expect(verifyAndFinalize({...callback,gateway:'torob'})).rejects.toThrow('transaction_gateway_mismatch');
      await expect(verifyAndFinalize({...callback,authority:"different"})).rejects.toThrow("zibal_track_id_mismatch");
      await expect(verifyAndFinalize({...callback,transactionId:String(id())})).rejects.toThrow("transaction_not_found");
      gatewayFixture.timeoutOnce=true;
      await expect(verifyAndFinalize(callback)).rejects.toThrow('gateway_timeout');
      expect(await db.collection('payment_transactions').findOne({_id:new Types.ObjectId(callback.transactionId)})).toMatchObject({status:'requested'});
      expect((await verifyAndFinalize(callback)).ok).toBe(true);
      expect((await verifyAndFinalize(callback)).ok).toBe(true);
      expect(await pools.findOne({ _id: pool._id })).toMatchObject({
        held: 0,
        consumed: 250,
      });
      expect((await updateInvoiceStatus(order, "paid")).ok).toBe(true);
      expect(await updateInvoiceStatus(order, "refunded")).toMatchObject({ ok: false, reason: "use_zibal_refund" });
      expect(await updateInvoiceStatus(order, "canceled")).toMatchObject({ ok: false, reason: "use_zibal_refund" });
      for (let i = 0; i < 2; i++)
        expect(await reconcileOrder(client, pool._id, order)).toBe("redeemed");
      const second = await createInvoice({
        ...confirmed,
        checkoutAttemptKey: randomUUID(),
      });
      expect(
        (await verifyAndFinalize(await payment(second._id, "bad"))).ok,
      ).toBe(false);
      expect(
        (await updateInvoiceStatus(String(second._id), "canceled")).ok,
      ).toBe(true);
      expect(await reconcileOrder(client, pool._id, String(second._id))).toBe(
        "released",
      );
      expect(await pools.findOne({ _id: pool._id })).toMatchObject({
        remaining: 750,
        held: 0,
        consumed: 250,
      });
      expect(
        (await Product.findById(productId))?.variants[0].inventory.quantity,
      ).toBe(3);
      const ref = randomUUID();
      for (let i = 0; i < 2; i++)
        expect(
          (await recordRefund(client, pool._id, order, ref, 425, "admin", false, [{line:0,amount:425}]))
            .restored,
        ).toBe(125);
      await expect(
        recordRefund(client, pool._id, order, randomUUID(), 426, "admin"),
      ).rejects.toThrow("OVER_REFUND");
      await recordRefund(client, pool._id, order, randomUUID(), 425, "admin");
      expect(await pools.findOne({ _id: pool._id })).toMatchObject({
        remaining: 1000,
        held: 0,
        consumed: 0,
      });
      const {dailyReport}=await import("./report");
      const today=Date.now();
      const period={from:new Date(today-86400000),until:new Date(today+86400000)};
      const days=await dailyReport(db,[pool._id],period);
      expect(days.find(day=>day.paid===1)).toMatchObject({
        refunded:850,productRefund:425,shippingRefund:0,unallocatedRefund:425,
        restored:250,payable:850,customers:1
      });
      await expect(recordRefund(client,pool._id,order,ref,425,"admin",false,
        [{line:"shipping",amount:425}])).rejects.toThrow("REFERENCE_CONFLICT");
      // Two independently keyed checkouts race for the last permitted use.
      // The earlier redeemed order counts even after its budget adjustment.
      await pools.updateOne(
        { _id: pool._id },
        { $set: { "checkout.limit": 2 } },
      );
      const attempt = () =>
        createInvoice({ ...confirmed, checkoutAttemptKey: randomUUID() });
      const race = await Promise.allSettled([attempt(), attempt()]);
      const wins = race.filter((r) => r.status === "fulfilled");
      expect(wins).toHaveLength(1);
      expect(
        await db
          .collection("campaign_ledger")
          .countDocuments({ status: "reserved" }),
      ).toBe(1);
      expect(
        (await Product.findById(productId))?.variants[0].inventory.quantity,
      ).toBe(2);
      expect((await previewInvoice(input)).campaign).toBeNull();
      const lastOrder = String(wins[0].value._id);
      await updateInvoiceStatus(lastOrder, "canceled");
      expect(await reconcileOrder(client, pool._id, lastOrder)).toBe(
        "released",
      );
      expect((await previewInvoice(input)).campaign?.summary.token).toBe(
        confirmed.campaignRequest.expected,
      );
      await pools.updateOne({ _id: pool._id }, { $set: { enabled: false } });
      await expect(attempt()).rejects.toThrow("CAMPAIGN_CHANGED");
      expect(
        (await Product.findById(productId))?.variants[0].inventory.quantity,
      ).toBe(3);
      expect(await pools.findOne({ _id: pool._id })).toMatchObject({
        remaining: 1000,
        held: 0,
      });
      const expired = await payment(new Types.ObjectId(lastOrder), "late");
      await expect(verifyAndFinalize(expired)).rejects.toThrow(
        "invoice_status_update_failed",
      );
      expect(
        await db
          .collection("payment_transactions")
          .findOne({ _id: new Types.ObjectId(expired.transactionId) }),
      ).toMatchObject({ status: "verified", meta: { campaignReview: true } });
      expect(
        await db.collection("campaign_ledger").findOne({ order: lastOrder }),
      ).toMatchObject({ status: "released", paymentReview: true });
      const giftPool = poolSchema.parse({
        ...pool,
        _id: "gift_2",
        version: 2,
        data: {
          ...pool.data,
          slug: "gift",
          prices: [],
          freight: null,
          groups: [
            {
              ...pool.data.groups[0],
              rules: [
                {
                  ...newRule("free"),
                  action: "gift",
                  sku: "TEST",
                  title: "هدیه",
                  cost: 50,
                },
              ],
            },
          ],
        },
      });
      await pools.insertOne(giftPool);
      const giftInput = {
        ...input,
        checkoutAttemptKey: randomUUID(),
        campaignRequest: { selected: ["free"] },
      };
      const preview = await previewInvoice(giftInput);
      expect(preview.grandTotal).toBe(1100);
      expect(preview.lines[1]).toMatchObject({
        giftRule: "free",
        lineTotal: 0,
        qty: 1,
      });
      const giftInvoice = await createInvoice({
        ...giftInput,
        campaignRequest: {
          selected: ["free"],
          expected: preview.campaign!.summary.token,
        },
      });
      expect(giftInvoice.lines[1].giftRule).toBe("free");
      expect(
        (await Product.findById(productId))?.variants[0].inventory.quantity,
      ).toBe(1);
      expect((await previewInvoice(giftInput)).lines).toHaveLength(1);
      await expect(
        createInvoice({
          ...giftInput,
          checkoutAttemptKey: randomUUID(),
          campaignRequest: {
            selected: ["free"],
            expected: preview.campaign!.summary.token,
          },
        }),
      ).rejects.toThrow("CAMPAIGN_CHANGED");
      expect(
        (await updateInvoiceStatus(String(giftInvoice._id), "canceled")).ok,
      ).toBe(true);
      expect(
        await reconcileOrder(client, giftPool._id, String(giftInvoice._id)),
      ).toBe("released");
      expect(
        (await Product.findById(productId))?.variants[0].inventory.quantity,
      ).toBe(3);
      expect(await pools.findOne({ _id: giftPool._id })).toMatchObject({
        held: 0,
        remaining: 1000,
      });
      const purchased = await createInvoice({
        ...giftInput,
        checkoutAttemptKey: randomUUID(),
        campaignRequest: {
          selected: ["free"],
          expected: preview.campaign!.summary.token,
        },
      });
      const returned = String(purchased._id);
      await db.collection("payment_transactions").insertOne({
        invoiceId: purchased._id,
        userId: user,
        amount: 1100,
        status: "paid",
      });
      expect((await updateInvoiceStatus(returned, "paid")).ok).toBe(true);
      expect(await reconcileOrder(client, giftPool._id, returned)).toBe(
        "redeemed",
      );
      await expect(
        recordRefund(
          client,
          giftPool._id,
          returned,
          randomUUID(),
          200,
          "admin",
          true,
        ),
      ).rejects.toThrow("REVIEW");
      const {receiveLine}=await import("./returns");
      const giftIndex=purchased.lines.findIndex(line=>line.giftRule);
      const receive=()=>receiveLine(client,giftPool._id,returned,giftIndex,1,"admin");
      await Promise.all([receive(),receive()]);
      expect(await db.collection("campaign_returns").countDocuments({order:returned})).toBe(1);
      await expect(receiveLine(client,giftPool._id,returned,giftIndex,99,"admin")).rejects.toThrow("INVALID_RETURN");
      // A settled historical invoice sold by kg, with inventory tracked in grams.
      const weightedProduct=id(), weightedVariant=id();
      await Product.collection.insertOne({
        _id:weightedProduct,slug:"weighted",title:"وزنی",productTypeId:id(),typeVersion:1,
        status:"active",variants:[{_id:weightedVariant,sku:"WEIGHT",active:true,
          price:{model:"per_unit",amount:1000,unitOfMeasure:"kg"},
          inventory:{trackingUnit:"g",quantity:1500}}]
      });
      const weightedIndex=purchased.lines.length;
      await db.collection<{lines:Record<string,unknown>[]}>("invoices").updateOne({_id:purchased._id},{$push:{lines:{
        productId:weightedProduct,variantId:weightedVariant,sku:"WEIGHT",title:"وزنی",
        productSlug:"weighted",priceModel:"per_unit",requestedQty:0.5,requestedUnit:"kg",
        unitOfMeasure:"kg",unitPriceBase:1000,unitPriceEffective:0,lineTotal:0,
      }}});
      const receiveWeight=(qty:number)=>receiveLine(client,giftPool._id,returned,weightedIndex,qty,"admin");
      await expect(receiveWeight(0.1251)).rejects.toThrow("INVALID_RETURN");
      await Promise.all([receiveWeight(0.125),receiveWeight(0.125)]);
      const weightStock=async()=>(await Product.findById(weightedProduct))?.variants[0].inventory.quantity;
      expect(await weightStock()).toBe(1625);
      await expect(receiveWeight(0.51)).rejects.toThrow("INVALID_RETURN");
      const receipt = randomUUID();
      await expect(recordRefund(
        client,giftPool._id,returned,receipt,1100,"admin",true,
      )).rejects.toThrow("REVIEW");
      for (let index=0;index<purchased.lines.length;index++) {
        const line=purchased.lines[index];
        await receiveLine(client,giftPool._id,returned,index,
          line.priceModel==="fixed"?line.qty??0:line.requestedQty??0,"admin");
      }
      await expect(recordRefund(
        client,giftPool._id,returned,receipt,1100,"admin",true,
      )).rejects.toThrow("REVIEW");
      await receiveWeight(0.5);
      for (let i = 0; i < 2; i++)
        await recordRefund(
          client,
          giftPool._id,
          returned,
          receipt,
          1100,
          "admin",
          true,
        );
      expect(await weightStock()).toBe(2000);
      expect(
        (await Product.findById(productId))?.variants[0].inventory.quantity,
      ).toBe(3);
      expect(
        await db.collection("invoices").findOne({ _id: purchased._id }),
      ).toMatchObject({ status: "refunded", grandTotal: 1100 });
      const [financialDay]=await dailyReport(db,[giftPool._id],period);
      const invoiceSnapshot=await db.collection("invoices").findOne({_id:purchased._id});
      const campaignSnapshot=invoiceSnapshot!.campaignSnapshot as {productSavings:number;savings:number;shippingSavings:number;gifts:Array<{retail:number}>};
      expect(financialDay).toMatchObject({
        paid:1,
        grossMerchandise:invoiceSnapshot!.subtotal,
        netMerchandise:Math.max(0,invoiceSnapshot!.subtotal-invoiceSnapshot!.discountTotal),
        campaignDiscount:campaignSnapshot.savings,
        shippingSubsidy:campaignSnapshot.shippingSavings,
      });
      expect(financialDay.giftRetail).toBe(campaignSnapshot.gifts.reduce((sum,gift)=>sum+gift.retail,0));
      const giftLines=(invoiceSnapshot!.lines as Array<{giftRule?:string;unitCostSnapshot?:number;costSnapshotEstimated?:boolean;qty?:number}>).filter(line=>line.giftRule);
      const giftCostKnown=giftLines.every(line=>typeof line.unitCostSnapshot==="number"&&!line.costSnapshotEstimated);
      expect(financialDay.giftCost).toBe(giftCostKnown?giftLines.reduce((sum,line)=>sum+(line.unitCostSnapshot??0)*(line.qty??1),0):null);
      const {productReport}=await import("./report");
      const productRows=await productReport(db,[giftPool._id],period);
      expect(productRows).toEqual(expect.arrayContaining([
        expect.objectContaining({sku:"TEST",title:"آزمون",gift:false,units:1,lineAmount:1000}),
        expect.objectContaining({sku:"TEST",title:"هدیه · آزمون",gift:true,units:1,lineAmount:0}),
      ]));
      const {persistCampaignEvents}=await import("./events");
      await persistCampaignEvents(db,{slug:giftPool.data.slug,visitor:"visitor-token-a",events:[
        {event:"landing_view"},{event:"fortune_read"},{event:"campaign_view"},
        {event:"reward_impression",reward:"free"},{event:"reward_selected",reward:"free"},{event:"checkout_started"},
      ]});
      await persistCampaignEvents(db,{slug:giftPool.data.slug,visitor:"visitor-token-a",events:[{event:"landing_view"}]});
      await expect(persistCampaignEvents(db,{slug:giftPool.data.slug,visitor:"visitor-token-a",events:[{event:"reward_selected",reward:"not_configured"}]})).resolves.toBe(false);
      const eventOnlyAt=new Date(Date.now()-86_400_000);
      await persistCampaignEvents(db,{slug:giftPool.data.slug,visitor:"visitor-token-b",events:[{event:"landing_view"}]},eventOnlyAt);
      const [funnelDay]=await dailyReport(db,[giftPool._id],period);
      expect(funnelDay).toMatchObject({uniqueVisitors:1,landingViews:2,fortuneReadings:1,campaignViews:1,rewardImpressions:1,rewardSelections:1,checkoutStarts:1});
      const {DateTime}=await import("luxon");
      const eventOnlyDay=DateTime.fromJSDate(eventOnlyAt).setZone("Asia/Tehran").toISODate();
      expect(await dailyReport(db,[giftPool._id],period)).toEqual(expect.arrayContaining([
        expect.objectContaining({_id:eventOnlyDay,uniqueVisitors:1,landingViews:1,paid:0}),
      ]));
      for (const field of [
        "CLIENT_ID",
        "CLIENT_SECRET",
        "USERNAME",
        "PASSWORD",
      ])
        vi.stubEnv("SNAPPPAY_" + field, "fixture");
      const { cancelSnappPayPayment, buildSnappPayCartList } =
        await import("@/payments/paymentService");
      const snapp = await createInvoice({
        ...giftInput,
        checkoutAttemptKey: randomUUID(),
        campaignRequest: {
          selected: ["free"],
          expected: preview.campaign!.summary.token,
        },
      });
      expect(buildSnappPayCartList(snapp)[0].cartItems).toHaveLength(1);
      const snappOrder = String(snapp._id);
      await db.collection("payment_transactions").insertOne({
        invoiceId: snapp._id,
        userId: user,
        gateway: "snapppay",
        amount: 1100,
        status: "paid",
        authority: "fixture",
        callbackURL: "http://localhost",
      });
      expect((await updateInvoiceStatus(snappOrder, "paid")).ok).toBe(true);
      const cancellations = await Promise.all([
        cancelSnappPayPayment(snappOrder),
        cancelSnappPayPayment(snappOrder),
      ]);
      expect(cancellations.filter((c) => c.ok)).toHaveLength(1);
      expect(await reconcileOrder(client, giftPool._id, snappOrder)).toBe(
        "refunded",
      );
      expect(await pools.findOne({ _id: giftPool._id })).toMatchObject({
        held: 0,
        remaining: 1000,
        consumed: 0,
      });
      expect(
        (await Product.findById(productId))?.variants[0].inventory.quantity,
      ).toBe(3);
      // Regular invoices also accept cumulative weighted warehouse receipts.
      const regularId = id();
      const source = await db.collection("invoices").findOne({ _id: purchased._id });
      const { campaignSnapshot: _campaign, checkoutAttemptKey: _attempt, ...regular } = source!;
      await db.collection("invoices").insertOne({
        ...regular, _id: regularId, number: "regular-" + regularId, status: "paid",
        lines: [{
          productId: weightedProduct, variantId: weightedVariant, sku: "WEIGHT",
          title: "وزنی", productSlug: "weighted", priceModel: "per_unit",
          requestedQty: 0.5, requestedUnit: "kg", unitOfMeasure: "kg",
          unitPriceBase: 1000, unitPriceEffective: 1000, lineTotal: 500,
        }],
      });
      await db.collection("payment_transactions").insertOne({
        invoiceId: regularId, userId: user, status: "paid", gateway: "zibal", amount: 1100,
      });
      const { receiveRegularLine } = await import("./returns");
      const receiveRegular = (qty: number) => receiveRegularLine(client, String(regularId), 0, qty, String(user));
      await expect(receiveRegular(0.1251)).rejects.toThrow("INVALID_RETURN");
      await Promise.all([receiveRegular(0.125), receiveRegular(0.125)]);
      expect(await weightStock()).toBe(2125);
      await expect(receiveRegular(0.51)).rejects.toThrow("INVALID_RETURN");
      await expect(receiveRegular(0.1)).rejects.toThrow("INVALID_RETURN");
      await db.collection("invoices").updateOne({ _id: regularId }, { $set: { status: "refunded" } });
      await expect(receiveRegular(0.5)).rejects.toThrow("REVIEW");
      await db.collection("invoices").updateOne({ _id: regularId }, { $set: { refundStockManagedSeparately: true } });
      await db.collection("refunds").insertOne({
        invoiceId: regularId, gateway: "zibal", status: "completed", amount: regular.grandTotal,
        meta: { zibal: { phase: "completed" } },
      });
      await receiveRegular(0.5);
      expect(await weightStock()).toBe(2500);
      expect(await db.collection("invoice_returns").countDocuments({ order: String(regularId) })).toBe(2);

      // Exercise stacked pricing through the real invoice and Zibal callback.
      await pools.updateOne({ _id: giftPool._id }, { $set: { enabled: false } });
      const stackA = poolSchema.parse({ ...pool, _id: "stacka_1", checkout: {
        ...pool.checkout!, stacking: "stack", priority: 2,
      }, data: { ...pool.data, slug: "stacka", freight: null, groups: [] } });
      const stackB = poolSchema.parse({ ...pool, _id: "stackb_1", checkout: {
        ...pool.checkout!, stacking: "stack", priority: 1,
      }, data: { ...pool.data, slug: "stackb", prices: [], freight: 50, groups: [{
        ...pool.data.groups[0], policy: "cumulative",
      }] } });
      await pools.insertMany([stackA, stackB]);
      const stackedInput = { ...input, checkoutAttemptKey: randomUUID(), campaignRequest: { selected: [] as string[] } };
      const stackedQuote = await previewInvoice(stackedInput);
      expect(stackedQuote.grandTotal).toBe(850);
      expect(stackedQuote.campaign?.summary.components?.map(part => part.pool)).toEqual(["stacka_1", "stackb_1"]);
      const stackedInvoice = await createInvoice({ ...stackedInput, campaignRequest: {
        selected: [], expected: stackedQuote.campaign!.summary.token,
      } });
      const stackedCallback = await payment(stackedInvoice._id, "stacked");
      expect((await verifyAndFinalize(stackedCallback)).ok).toBe(true);
      expect((await verifyAndFinalize(stackedCallback)).ok).toBe(true);
      expect(await pools.findOne({ _id: stackA._id })).toMatchObject({ held: 0, consumed: 100 });
      expect(await pools.findOne({ _id: stackB._id })).toMatchObject({ held: 0, consumed: 150 });

      // Guest preview and the persisted invoice must use the same measured price.
      await pools.updateMany({ _id: { $in: [stackA._id, stackB._id] } }, { $set: { enabled: false } });
      const guestPool = poolSchema.parse({ ...pool, _id: "guest_1",
        checkout: { ...pool.checkout!, catalog: true, guestPricing: true },
        data: { ...pool.data, slug: "guest", freight: null, groups: [],
          prices: [{ id: "p", sku: "WEIGHT", name: "وزنی", price: 800 }] } });
      await pools.insertOne(guestPool);
      const guestInput = { ...input, userId: undefined, guestCampaign: true,
        checkoutAttemptKey: randomUUID(), campaignRequest: { selected: [] as string[] },
        lines: [{ productId: String(weightedProduct), variantId: String(weightedVariant),
          requestedQty: 250, requestedUnit: "g" }] };
      const guestQuote = await previewInvoice(guestInput);
      expect(guestQuote.campaign?.summary.productSavings).toBe(50);
      const guestInvoice = await createInvoice({ ...guestInput, userId: String(user),
        campaignRequest: { selected: [], expected: guestQuote.campaign!.summary.token } });
      expect(guestInvoice.grandTotal).toBe(300);
      expect(await pools.findOne({ _id: guestPool._id })).toMatchObject({ held: 50, remaining: 950 });
    } finally {
      await mongoose.disconnect();
      vi.unstubAllEnvs();
    }
  },
  20000,
);
