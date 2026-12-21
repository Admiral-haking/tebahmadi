"use client";

import { useEffect, useRef, useState } from "react";
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle,
  LinearProgress, Stack, Typography,
} from "@mui/material";
import { planRewardSelection, type RewardChoice } from "./reward-selection";
import { shouldOpenRewardPicker } from "./reward-focus";

type Card = RewardChoice & {
  title: string;
  description: string;
  groupTitle: string;
  gift?: string;
  giftSku?: string;
  requirements: (string | undefined)[];
  action: "fixed" | "percent" | "shipping" | "gift" | "message";
  amount: number;
  cap: number;
};

function benefit(card: Card) {
  const number = (value: number) => value.toLocaleString("fa-IR");
  switch (card.action) {
    case "gift": return [card.gift || "هدیهٔ کالایی", card.giftSku].filter(Boolean).join(" · ");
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
                <Typography variant="body2">{count.toLocaleString("fa-IR")} از {limit.toLocaleString("fa-IR")} انتخاب</Typography>
                <LinearProgress variant="determinate" value={Math.min(100, count / limit * 100)}
                  aria-label="پیشرفت انتخاب هدایا" sx={{ my: 1 }} />
                <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" }, gap: 1.5 }}>
                  {cards.map(card => {
                    const checked = card.confirmed || selected.includes(card.id);
                    return <Box key={card.id} sx={{ border: "1px solid", borderColor: checked ? "success.main" : "divider", borderRadius: 2, p: 2 }}>
                      <Typography fontWeight={700}>{card.title}</Typography>
                      <Typography>{benefit(card)}</Typography>
                      {card.description && <Typography variant="body2">{card.description}</Typography>}
                      {!!card.requirements.length && <Typography variant="body2">نیازمند {card.requirements.join("، ")}</Typography>}
                      <Typography variant="caption" display="block">{card.locked ? "انتخاب قفل شده" : card.reason}</Typography>
                      <Button disabled={card.locked} onClick={() => choose(card.id, !checked)}>
                        {checked ? "حذف انتخاب" : "انتخاب"}
                      </Button>
                    </Box>;
                  })}
                </Box>
              </Box>;
            })}
        </Stack>
      </DialogContent>
      <DialogActions><Button onClick={() => { setOpen(false); setPending(undefined); }}>بستن</Button></DialogActions>
    </Dialog>
  </>;
}
