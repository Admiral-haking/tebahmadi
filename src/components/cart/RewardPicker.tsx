"use client";

import { useEffect, useRef, useState } from "react";
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle,
  LinearProgress, Stack, Typography,
} from "@mui/material";
import OptimizedImage from "@/components/image";
import { groupGiftVariants, planRewardSelection, type RewardChoice } from "./reward-selection";
import { shouldOpenRewardPicker } from "./reward-focus";

type Card = RewardChoice & {
  title: string;
  description: string;
  groupTitle: string;
  minimum: number;
  gift?: string;
  giftSource?: "catalog" | "custom";
  giftQuantity?: number;
  giftSku?: string;
  giftProductId?: string;
  giftMediaId?: string;
  giftAttributes?: { label: string; value: string }[];
  requirements: (string | undefined)[];
  action: "fixed" | "percent" | "shipping" | "gift" | "message";
  amount: number;
  cap: number;
};

function variantLabel(card: Card) {
  return card.giftAttributes?.map(attribute => `${attribute.label}: ${attribute.value}`).join(" · ") || "";
}

function GiftDetails({ card }: { card: Card }) {
  if (card.action !== "gift") return null;
  return <Stack direction="row" spacing={1.5} alignItems="center" sx={{ my: 1 }}>
    {card.giftMediaId && <OptimizedImage src={`/api/media/${card.giftMediaId}`} alt="" width={72} height={72}
      loading="lazy" transparentBackground containerStyle={{ borderRadius: 8 }} />}
    <Box sx={{ minWidth: 0 }}>
      {card.gift && <Typography variant="body2">{card.gift}{(card.giftQuantity ?? 1) > 1 ? ` · تعداد ${card.giftQuantity}` : ""}</Typography>}
      {card.giftSource === "custom" && <Typography variant="caption" color="success.main">گیفت ویژهٔ جشنواره</Typography>}
      {variantLabel(card) && <Typography variant="body2">{variantLabel(card)}</Typography>}
      {card.giftSku && <Typography variant="caption" component="div">کد تنوع <bdi>{card.giftSku}</bdi></Typography>}
    </Box>
  </Stack>;
}

function RewardCard({ cards, selected, choose }: {
  cards: Card[]; selected: string[]; choose: (id: string, checked: boolean) => void;
}) {
  const [viewId, view] = useState(() => (
    cards.find(card => card.confirmed || selected.includes(card.id)) ??
    cards.find(card => card.reason === "در انتظار انتخاب") ?? cards[0]
  ).id);
  const card = cards.find(item => item.id === viewId) ?? cards[0];
  const checked = card.confirmed || selected.includes(card.id);
  return <Box sx={{ border: "1px solid", borderColor: checked ? "success.main" : "divider", borderRadius: 2, p: 2 }}>
    <Typography fontWeight={700}>{card.title}</Typography>
    {cards.length > 1 && <Box component="label" sx={{ display: "block", my: 1 }}>
      تنوع هدیه
      <Box component="select" value={card.id} onChange={event => view(event.target.value)}
        sx={{ display: "block", width: "100%", minHeight: 40, mt: 0.5, px: 1, border: "1px solid",
          borderColor: "divider", borderRadius: 1, bgcolor: "background.paper", color: "text.primary" }}>
        {cards.map(item => <option key={item.id} value={item.id}>
          {[item.gift, variantLabel(item), item.giftSku, item.reason === "موجودی کافی نیست" ? "ناموجود" : ""].filter(Boolean).join(" · ")}
        </option>)}
      </Box>
    </Box>}
    <GiftDetails card={card} />
    <Typography>{benefit(card)}</Typography>
    {card.description && <Typography variant="body2">{card.description}</Typography>}
    {!!card.requirements.length && <Typography variant="body2">نیازمند {card.requirements.join("، ")}</Typography>}
    <Typography variant="caption" display="block">{card.locked ? "انتخاب قفل شده" : card.reason}</Typography>
    <Button disabled={card.locked} onClick={() => choose(card.id, !checked)}>
      {checked ? "حذف انتخاب" : "انتخاب"}
    </Button>
  </Box>;
}

function benefit(card: Card) {
  const number = (value: number) => value.toLocaleString("fa-IR");
  switch (card.action) {
    case "gift": return [card.gift || "هدیهٔ کالایی", (card.giftQuantity ?? 1) > 1 ? `تعداد ${card.giftQuantity}` : undefined, card.giftSku].filter(Boolean).join(" · ");
    case "percent": return `تخفیف ${number(card.amount)}٪ تا سقف ${number(card.cap)} تومان`;
    case "fixed": return `تخفیف ${number(card.amount)} تومان`;
    case "shipping": return `کاهش هزینهٔ ارسال تا ${number(card.amount)} تومان`;
    default: return "اطلاع‌رسانی";
  }
}

export default function RewardPicker({ options, selected, onChange, loading, focus, slug }: {
  options?: Card[];
  selected: string[];
  loading: boolean;
  focus?: string;
  slug?: string;
  onChange: (id: string, checked: boolean, conflicts: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<{ id: string; checked: boolean; conflicts: string[] }>();
  const [message, setMessage] = useState("");
  const openedFromCampaign = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (openedFromCampaign.current !== focus && shouldOpenRewardPicker(focus, slug, options?.length ?? 0)) {
      openedFromCampaign.current = focus;
      setOpen(true);
    }
  }, [focus, slug, options]);

  function choose(id: string, checked: boolean) {
    const plan = planRewardSelection(options ?? [], selected, id, checked);
    if (plan.kind === "blocked") {
      setMessage(plan.message);
      return;
    }
    setMessage("");
    setPending({ id, checked, conflicts: plan.kind === "confirm" ? plan.conflicts : [] });
  }

  function confirm() {
    if (!pending || !options) return;
    const plan = planRewardSelection(options, selected, pending.id, pending.checked);
    if (plan.kind === "blocked" ||
        JSON.stringify(plan.kind === "confirm" ? plan.conflicts : []) !== JSON.stringify(pending.conflicts)) {
      setPending(undefined);
      setMessage("شرایط هدیه تغییر کرده است. دوباره انتخاب کنید.");
      return;
    }
    onChange(pending.id, pending.checked, pending.conflicts);
    setPending(undefined);
  }

  const groups = [...new Set(options?.map(option => option.group) ?? [])];
  const chosen = options?.find(option => option.id === pending?.id);
  if (!open && !options?.length) return null;
  return <>
    {!!options?.length && <Button variant="outlined" onClick={() => {
      setMessage(""); setPending(undefined); setOpen(true);
    }}>مشاهده و انتخاب هدایا</Button>}
    <Dialog open={open} onClose={() => { setOpen(false); setPending(undefined); }}
      dir="rtl" fullWidth maxWidth="md" aria-labelledby="reward-picker-title">
      <DialogTitle id="reward-picker-title">انتخاب هدایا و مزایا</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ py: 1 }}>
          {message && <Alert severity="info" role="status">{message}</Alert>}
          {!options ? <Typography role="status">{loading ? "در حال بررسی سبد خرید…" : "این جشنواره دیگر برای سبد در دسترس نیست."}</Typography>
            : !options.length ? <Typography>هدیه‌ای برای این سبد در دسترس نیست.</Typography>
            : pending && chosen ? <Box>
              <Typography variant="h6">{pending.checked ? "تأیید انتخاب" : "تأیید حذف"} · {chosen.title}</Typography>
              <GiftDetails card={chosen} />
              <Typography>{benefit(chosen)}</Typography>
              {!!pending.conflicts.length && <Alert severity="warning" sx={{ mt: 1 }}>
                با این انتخاب، موارد زیر حذف می‌شوند
                <ul>{pending.conflicts.map(id => <li key={id}>{options.find(o => o.id === id)?.title ?? id}</li>)}</ul>
              </Alert>}
              <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
                <Button variant="contained" onClick={confirm}>تأیید</Button>
                <Button onClick={() => setPending(undefined)}>بازگشت</Button>
              </Stack>
            </Box> : groups.map(group => {
              const cards = options.filter(option => option.group === group);
              const count = cards.filter(option => option.confirmed || selected.includes(option.id)).length;
              const limit = cards[0].limit;
              return <Box key={group}>
                <Typography variant="h6">{cards[0].groupTitle}</Typography>
                <Typography variant="body2">
                  {cards[0].minimum > 0
                    ? `حداقل ${cards[0].minimum.toLocaleString("fa-IR")} و حداکثر ${limit.toLocaleString("fa-IR")} انتخاب`
                    : `حداکثر ${limit.toLocaleString("fa-IR")} انتخاب`} · {count.toLocaleString("fa-IR")} انتخاب شده
                </Typography>
                <LinearProgress variant="determinate" value={Math.min(100, count / limit * 100)}
                  aria-label="پیشرفت انتخاب هدایا" sx={{ my: 1 }} />
                <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" }, gap: 1.5 }}>
                  {groupGiftVariants(cards).map(variants => <RewardCard key={variants[0].id}
                    cards={variants} selected={selected} choose={choose} />)}
                </Box>
                {cards.length > 1 && <Box component="details" sx={{ mt: 2 }}>
                  <Box component="summary" sx={{ cursor: "pointer", py: 1 }}>مقایسه گزینه‌ها</Box>
                  <Box sx={{ overflowX: "auto" }}>
                    <Box component="table" sx={{ width: "100%", borderCollapse: "collapse", textAlign: "right",
                      "& th, & td": { borderBottom: "1px solid", borderColor: "divider", p: 1, verticalAlign: "top" } }}>
                      <thead><tr><th scope="col">گزینه</th><th scope="col">مزیت</th><th scope="col">شرایط</th></tr></thead>
                      <tbody>{cards.map(card => <tr key={card.id}>
                        <th scope="row">{card.title}{card.action === "gift" && <div>{variantLabel(card)} <bdi>{card.giftSku}</bdi></div>}</th>
                        <td>{benefit(card)}</td><td>{card.locked ? "انتخاب قفل شده" : card.reason}
                          {!!card.requirements.length && <div>نیازمند {card.requirements.join("، ")}</div>}</td>
                      </tr>)}</tbody>
                    </Box>
                  </Box>
                </Box>}
              </Box>;
            })}
        </Stack>
      </DialogContent>
      <DialogActions><Button onClick={() => { setOpen(false); setPending(undefined); }}>بستن</Button></DialogActions>
    </Dialog>
  </>;
}
