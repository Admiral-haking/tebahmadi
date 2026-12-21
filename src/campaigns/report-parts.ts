// Resolve the immutable component belonging to a ledger row. Older invoices
// have a single, unwrapped campaign snapshot.
export function reportCampaignPart() {
  return { $cond: [
    { $isArray: "$invoice.campaignSnapshot.components" },
    { $first: { $filter: { input: "$invoice.campaignSnapshot.components", as: "part",
      cond: { $and: [{ $eq: ["$$part.pool", "$pool"] }, { $eq: ["$$part.version", "$version"] }] } } } },
    "$invoice.campaignSnapshot",
  ] };
}

// Paid lines belong to the order; scoped gift lines belong to their campaign.
export function reportLineInPools(line: string, pools: string) {
  return { $or: [
    { $eq: [{ $ifNull: [line, null] }, null] },
    { $not: [{ $regexMatch: { input: { $ifNull: [line, ""] }, regex: "~" } }] },
    { $in: [{ $first: { $split: [{ $ifNull: [line, ""] }, "~"] } }, pools] },
  ] };
}
