import {ObjectId} from "mongodb";
import {dailyReport,paymentDayReport,rewardReport,productReport,reportPeriod} from "@/campaigns/report";
import {customerCohortReport} from "@/campaigns/customer-cohorts";
import { giftRules, giftInventoryForRules } from "@/campaigns/gifts";
import { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, requirePermission } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import { supportsMongoTransactions } from "@/lib/mongo";
import { readVersion } from "@/campaigns/store";
import { poolSchema, type Entry } from "@/campaigns/ledger";
import { checkScope, type Pool } from "@/campaigns/checkout";
import { reconcileOrder } from "@/campaigns/reconcile";
import { reportPoolIds } from "@/campaigns/report-pools";
import { hasTargeting } from "@/campaigns/targeting";
import { validateTargetReferences } from "@/campaigns/target-references";
import { hasFortuneGateIndexes } from "@/campaigns/fortune-gate";
import { guestRewardsEligible } from "@/campaigns/guest-pricing";
const key = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/);
const input = z.discriminatedUnion("operation", [
  z.strictObject({
    operation:z.literal("receive"),slug:key,version:z.int().positive(),
    order:z.string().regex(/^[a-f0-9]{24}$/),index:z.int().nonnegative(),target:z.number().positive()
  }),
  z.strictObject({
    operation: z.literal("enable"),
    refund: z.enum(["retain", "full", "proportional"]),
    stacking: z.enum(["exclusive", "stack"]).optional(),
    slug: key,
    version: z.int().positive(),
    budget: z.int().positive(),
    dailyBudget:z.int().positive().optional(),
    catalog: z.boolean().optional(),
    guestPricing: z.boolean().optional(),
    guestRewards: z.boolean().optional(),
    giftFreightCap: z.int().nonnegative().optional(),
    priority: z.int(),
    coupons: z.enum(["exclude", "after"]),
    limit: z.int().positive().nullable(),
    minutes: z.int().min(1).max(525600),
  }),
  z.strictObject({
    operation: z.literal("stop"),
    slug: key,
    version: z.int().positive(),
  }),
  z.strictObject({
    operation: z.literal("retry"),
    slug: key,
    version: z.int().positive(),
    order: z.string().regex(/^[0-9a-f]{24}$/),
  }),
]);
const reply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
async function handle(req: NextRequest, write: boolean) {
  try {
    const user = await requirePermission(req, "promotions:write");
    if (!user.roles.includes("admin"))
      return reply({ error: "دسترسی مدیر لازم است" }, 403);
    const mongo = await connectMongoose();
    const db = mongo.connection.db!;
    const pools = db.collection<Pool>("campaign_pools");
    const ledger = db.collection<Entry>("campaign_ledger");
    if (!write) {
      const slug = key.parse(req.nextUrl.searchParams.get("slug"));
      const rows = await pools
        .find(
          { "data.slug": slug, checkout: { $exists: true } },
          { projection: { data: 0 } },
        )
        .sort({ version: -1 })
        .limit(20)
        .toArray();
      const params=req.nextUrl.searchParams;
      if(params.has("start")||params.has("end")){
        const period=reportPeriod.parse({start:params.get("start"),end:params.get("end")});
        const ids=await reportPoolIds(db,slug);
        const cohortResult=customerCohortReport(db,ids,period).then(cohorts=>({cohorts,cohortsError:""})).catch(error=>({
          cohorts:null,cohortsError:error instanceof Error && error.message==="COHORT_REPORT_TOO_LARGE"
            ? "بازهٔ گزارش مشتریان را کوتاه‌تر کنید." : "دریافت گزارش مشتریان ممکن نشد."
        }));
        const [days,paymentDays,rewards,products,customers]=await Promise.all([
          dailyReport(db,ids,period),paymentDayReport(db,ids,period),rewardReport(db,ids,period,201),productReport(db,ids,period,201),cohortResult,
        ]);
        return reply({days,paymentDays,rewards:rewards.slice(0,200),products:products.slice(0,200),
          rewardsTruncated:rewards.length>200,productsTruncated:products.length>200,...customers});
      }
      const recent = await ledger
        .find(
          { pool: { $in: rows.map((r) => r._id) } },
          {
            projection: {
              pool: 1,
              primaryPool: 1,
              order: 1,
              status: 1,
              expires: 1,
              created: 1,
              paymentReview: 1,
              cancellationPending: 1,
              refunded: 1,
              restored: 1,
              "quote.cost": 1,
              "quote.payable": 1,
            },
          },
        )
        .sort({ created: -1 })
        .limit(50)
        .toArray();
      const invoices=await db.collection("invoices").find({
        _id:{$in:recent.filter(r=>r.status==="redeemed" && ObjectId.isValid(r.order)).map(r=>new ObjectId(r.order))},
        $and:[
          {$or:[{status:"paid"},{status:"refunded",refundStockManagedSeparately:true}]},
          {$or:[{"campaignSnapshot.pool":{$in:rows.map(r=>r._id)}},{"campaignSnapshot.components.pool":{$in:rows.map(r=>r._id)}}]}
        ]
      },{projection:{"lines.title":1,"lines.sku":1,"lines.requestedQty":1,"lines.requestedUnit":1,"lines.unitOfMeasure":1,"lines.qty":1,"lines.receivedQty":1,"lines.giftRule":1,"lines.priceModel":1}}).toArray();
      return reply({
        items:Object.fromEntries(invoices.map(i=>[String(i._id),i.lines])),
        enabled: process.env.CAMPAIGN_CHECKOUT === "1",
        transactions: supportsMongoTransactions(),
        rows,
        recent,
      });
    }
    if (
      req.headers.get("sec-fetch-site") === "cross-site" ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json"
    )
      return reply({ error: "درخواست نامعتبر" }, 403);
    const command = input.parse(await req.json());
    const { slug, version } = command;
    const _id = slug + "_" + version;
    const primary = "order" in command ? (await ledger.findOne({ pool: _id, order: command.order }, { projection: { primaryPool: 1 } }))?.primaryPool ?? _id : _id;
    const actor = String(user._id);
    if(command.operation==="receive"){
      await requirePermission(req,"orders:write");
      const {receiveLine}=await import("@/campaigns/returns");
      return reply({result:await receiveLine(mongo.connection.getClient(),primary,command.order,command.index,command.target,actor)});
    }
    if (command.operation === "retry")
      return reply({
        result: await reconcileOrder(
          mongo.connection.getClient(),
          primary,
          command.order,
        ),
      });
    if (command.operation === "stop") {
      await pools.updateOne(
        {
          _id,
          version,
          enabled: true,
          "data.slug": slug,
          checkout: { $exists: true },
        },
        {
          $set: {
            enabled: false,
            "checkout.actor": actor,
            "checkout.updated": new Date(),
          },
        },
      );
      return reply({ result: "stopped" });
    }
    if (process.env.CAMPAIGN_CHECKOUT !== "1" || !supportsMongoTransactions())
      return reply(
        { error: "اتصال مالی یا تراکنش پایگاه داده فعال نیست" },
        409,
      );
    const revision = await readVersion(slug);
    if (!revision || revision.version !== version)
      return reply({ error: "نسخه تغییر کرده است" }, 409);
    const data = revision.data;
    if (data.requireFortune && (command.catalog || command.guestPricing))
      return reply({ error: "قیمت وابسته به فال را نمی‌توان عمومی نمایش داد." }, 422);
    if (data.requireFortune && !await hasFortuneGateIndexes(db))
      return reply({ error: "ابتدا ایندکس‌های اتصال فال را آماده کنید." }, 409);
    if (hasTargeting(data.targeting) && (command.catalog || command.guestPricing))
      return reply({ error: "جشنواره دارای شرط مشتری یا سبد را نمی‌توان به عنوان قیمت عمومی نمایش داد." }, 422);
    if (!(await validateTargetReferences(db, data.targeting)))
      return reply({ error: "برخی مشتریان، دسته‌ها یا تنوع‌های انتخاب‌شده معتبر نیستند." }, 422);
    if (data.appearance) {
      const { validAppearanceAsset } = await import("@/campaigns/appearance-assets");
      if (!(await validAppearanceAsset(db, data.appearance)))
        return reply({ error: "کنتراست رنگ‌ها یا تصویر انتخاب‌شده در گالری معتبر نیست." }, 422);
    }
    try {
      checkScope(data);
    } catch {
      return reply(
        {
          error:
            "تاریخ و قیمت‌ها را کامل کنید. شناسهٔ هدیه را بررسی کنید.",
        },
        422,
      );
    }
    if (Date.parse(data.end!) <= Date.now())
      return reply({ error: "زمان جشنواره پایان یافته است." }, 422);
    const guestPool = {
      checkout: { catalog: command.catalog, guestPricing: command.guestPricing,
        guestRewards: command.guestRewards, limit: command.limit },
      data,
    };
    if (command.guestRewards && !guestRewardsEligible(guestPool))
      return reply({ error: "قوانین مهمان فقط می‌توانند هدیه و ارسال غیرشخصی باشند؛ بهای هدیه، SKU، انتخاب‌ها و تنظیم قیمت عمومی را بررسی کنید." }, 422);
    if (command.guestPricing && (!command.catalog || command.limit !== null ||
        data.freight !== null || !data.prices.length ||
        (data.groups.length > 0 && !guestRewardsEligible(guestPool))))
      return reply({ error: "قیمت عمومی مهمان فقط با قیمت کالا و قواعد هدیه/ارسال امن، بدون شرط شخصی یا سقف هر مشتری مجاز است." }, 422);
    const campaignGiftRules = giftRules(data);
    const giftSkus = [...new Set(campaignGiftRules.map((r) => r.sku))];
    if (campaignGiftRules.some((rule) => rule.giftSource === "custom" && rule.giftStock === undefined))
      return reply({ error: "موجودی اولیهٔ هر گیفت دستی را در تعریف جایزه وارد کنید." }, 422);
    if (giftSkus.length && command.giftFreightCap === undefined)
      return reply({ error: "سقف هزینهٔ حمل اضافهٔ هدیه را تعیین کنید." }, 422);
    const gifts = await giftInventoryForRules(db, campaignGiftRules, undefined, { includeUnavailable: true });
    if (gifts.size !== giftSkus.length)
      return reply({ error: "موجودی یا شناسهٔ تنوع هدیه معتبر نیست." }, 422);
    if (command.guestRewards) {
      for (const group of data.groups) {
        const giftRules = group.rules.filter((rule) => rule.action === "gift");
        let canFulfill = true;
        if (group.policy === "cumulative") {
          const requiredBySku = new Map<string, number>();
          for (const rule of giftRules)
            requiredBySku.set(rule.sku, (requiredBySku.get(rule.sku) ?? 0) + (rule.giftQuantity ?? 1));
          canFulfill = [...requiredBySku].every(([sku, quantity]) =>
            (gifts.get(sku)?.available ?? 0) >= quantity);
        } else {
          let availableChoices = group.rules.filter((rule) => rule.action !== "gift").length;
          const bySku = new Map<string, number[]>();
          for (const rule of giftRules) bySku.set(rule.sku, [...(bySku.get(rule.sku) ?? []), rule.giftQuantity ?? 1]);
          for (const [sku, quantities] of bySku) {
            let remaining = gifts.get(sku)?.available ?? 0;
            for (const quantity of quantities.sort((a, b) => a - b)) {
              if (quantity > remaining) break;
              remaining -= quantity;
              availableChoices++;
            }
          }
          canFulfill = availableChoices >= (group.minSelections ?? 0);
        }
        if (!canFulfill)
          return reply({ error: `موجودی هدیه‌های گروه «${group.title}» برای اجرای وعده کافی نیست.` }, 422);
      }
    }
    const skus = data.prices.map((line) => line.sku);
    if (skus.length) {
      const matches = await db
        .collection("products")
        .aggregate<{ _id: string; count: number }>([
          { $match: { status: "active", "variants.sku": { $in: skus } } },
          { $unwind: "$variants" },
          {
            $match: {
              "variants.sku": { $in: skus },
              "variants.active": true,
              "variants.price.model": { $in: ["fixed", "per_unit"] },
            },
          },
          { $group: { _id: "$variants.sku", count: { $sum: 1 } } },
        ])
        .toArray();
      if (matches.length !== skus.length || matches.some((m) => m.count !== 1))
        return reply(
          { error: "شناسه‌های کالا باید یکتا، فعال و دارای مدل قیمت معتبر باشند." },
          422,
        );
    }
    const indexes = await ledger.indexes();
    if (
      !indexes.some((i) => i.unique && i.key.pool === 1 && i.key.order === 1) ||
      !indexes.some((i) => i.unique && i.key.receipt === 1)
    )
      return reply({ error: "ایندکس‌های دفتر مالی را آماده کنید." }, 409);
    const row = poolSchema.parse({
      _id,
      version,
      data,
      stock: Object.fromEntries([...gifts].map(([sku, gift]) => [sku, gift.available])),
      enabled: true,
      timeoutMs: command.minutes * 60000,
      remaining: command.budget,
      budget: command.budget,
      consumed: 0,
      held: 0,
      checkout: {
        refund: command.refund,
        stacking: command.stacking ?? "exclusive",
        mappings: [...gifts.values()].filter((g) => g.source === "catalog" && g.variantId).map((g) => ({
          sku: g.sku,
          variant: g.variantId!,
        })),
        catalog: command.catalog === true,
        guestPricing: command.guestPricing === true,
        guestRewards: command.guestRewards === true,
        ...(giftSkus.length ? { giftFreightCap: command.giftFreightCap } : {}),
        priority: command.priority,
        coupons: command.coupons,
        dailyBudget:command.dailyBudget,
        limit: command.limit,
        actor,
        updated: new Date(),
      },
    });
    await pools.insertOne(row, { writeConcern: { w: "majority" } });
    return reply({ result: "enabled" });
  } catch (e) {
    if(e instanceof Error && e.message==="REPORT_TOO_LARGE")return reply({error:"تعداد نسخه‌های مالی بیش از سقف گزارش است."},422);
    if(e instanceof Error && e.message==="INVALID_ALLOCATION")return reply({error:"جمع ردیف‌ها باید با رسید برابر باشد و از مانده هر ردیف بیشتر نشود."},400);
    if (e instanceof HttpError)
      return reply({ error: "دسترسی ندارید" }, e.status);
    if (e instanceof z.ZodError || e instanceof SyntaxError)
      return reply({ error: "ورودی نامعتبر است" }, 400);
    if ((e as { code?: number }).code === 11000)
      return reply(
        { error: "این نسخه قبلاً ثبت شده است. نسخه جدید بسازید." },
        409,
      );
    return reply({ error: "نیاز به بررسی دفتر مالی" }, 500);
  }
}
export const GET = (req: NextRequest) => handle(req, false);
export const POST = (req: NextRequest) => handle(req, true);
