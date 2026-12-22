// MongoDB expression matching paidMerchandiseLineAmounts. Decimal arithmetic
// keeps the largest-remainder allocation exact for integer Toman values.
function safeMoney(value: unknown) {
  return { $cond: [{ $isNumber: value }, { $and: [
    { $gte: [value, 0] }, { $lte: [value, Number.MAX_SAFE_INTEGER] },
    { $eq: [value, { $trunc: value }] },
  ] }, false] };
}
function gift(line: string) {
  return { $ne: [{ $ifNull: [line + ".giftRule", ""] }, ""] };
}
function sameOptional(a: unknown, b: unknown) {
  return { $or: [{ $eq: [{ $ifNull: [a, null] }, null] },
    { $eq: [{ $ifNull: [b, null] }, null] }, { $eq: [a, b] }] };
}
// Converting a BSON double directly to decimal rounds to 15 significant digits.
function decimalMoney(value: unknown) {
  return { $toDecimal: { $toLong: value } };
}

export function paidLineAmountsExpression() {
  const weights = { $map: { input: { $range: [0, { $size: "$$lines" }] }, as: "i", in: {
    $let: { vars: { line: { $arrayElemAt: ["$$lines", "$$i"] },
      itemIndex: { $size: { $filter: { input: { $slice: ["$$lines", "$$i"] }, as: "prior",
        cond: { $not: [gift("$$prior")] } } } } }, in: {
      $let: { vars: { item: { $arrayElemAt: ["$$items", "$$itemIndex"] } }, in: {
        $cond: [gift("$$line"),
          { $cond: [{ $eq: ["$$line.lineTotal", 0] }, 0, null] },
          { $cond: [{ $and: [safeMoney("$$line.lineTotal"), safeMoney("$$item.original"),
            safeMoney("$$item.saving"), { $eq: ["$$line.lineTotal", "$$item.original"] },
            { $lte: ["$$item.saving", "$$line.lineTotal"] },
            sameOptional("$$item.sku", "$$line.sku"),
            sameOptional("$$item.variant", { $convert: { input: "$$line.variantId", to: "string", onError: null, onNull: null } }),
          ] }, { $subtract: ["$$line.lineTotal", "$$item.saving"] }, null] },
        ],
      } } },
    } },
  } };
  const shares = { $map: { input: { $range: [0, { $size: "$$weights" }] }, as: "i", in: {
    $let: { vars: { numerator: { $multiply: [decimalMoney("$$net"),
      decimalMoney({ $arrayElemAt: ["$$weights", "$$i"] })] }, divisor: decimalMoney("$$total") }, in: {
      $let: { vars: { rem: { $mod: ["$$numerator", "$$divisor"] } }, in: {
        i: "$$i", rem: "$$rem",
        floor: { $divide: [{ $subtract: ["$$numerator", "$$rem"] }, "$$divisor"] },
      } },
    } },
  } } };
  const rounded = { $map: { input: "$$shares", as: "s", in: {
    $let: { vars: { rank: { $size: { $filter: { input: "$$shares", as: "other", cond: {
      $or: [{ $gt: ["$$other.rem", "$$s.rem"] },
        { $and: [{ $eq: ["$$other.rem", "$$s.rem"] }, { $lt: ["$$other.i", "$$s.i"] }] }],
    } } } } }, in: { $toLong: { $add: ["$$s.floor", { $cond: [{ $lt: ["$$rank", "$$left"] }, 1, 0] }] } } },
  } } };
  return { $let: { vars: {
    lines: { $cond: [{ $isArray: "$invoice.lines" }, "$invoice.lines", []] },
    items: { $cond: [{ $isArray: "$invoice.campaignSnapshot.items" }, "$invoice.campaignSnapshot.items", []] },
  }, in: {
    $let: { vars: { weights }, in: {
      $let: { vars: { total: { $sum: "$$weights" } }, in: {
        $cond: [{ $and: [
          { $isArray: "$invoice.campaignSnapshot.items" },
          { $eq: [{ $size: "$$items" }, { $size: { $filter: { input: "$$lines", as: "line", cond: { $not: [gift("$$line")] } } } }] },
          { $not: [{ $in: [null, "$$weights"] }] }, safeMoney("$$total"),
          safeMoney("$invoice.grandTotal"), safeMoney("$invoice.shippingTotal"),
        ] }, {
          $let: { vars: { net: { $subtract: ["$invoice.grandTotal", "$invoice.shippingTotal"] } }, in: {
            $cond: [{ $and: [{ $gte: ["$$net", 0] }, { $lte: ["$$net", "$$total"] }] }, {
              $cond: [{ $eq: ["$$total", 0] }, { $map: { input: "$$weights", as: "w", in: 0 } }, {
                $let: { vars: { shares }, in: {
                  $let: { vars: { left: { $subtract: [decimalMoney("$$net"), { $sum: "$$shares.floor" }] } }, in: rounded },
                } },
              }],
            }, null],
          } },
        }, null],
      } },
    } },
  } } };
}
