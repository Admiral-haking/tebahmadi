import { Box, Container, Stack, Typography } from "@mui/material";
import { BrandIcon } from "@/components/brand-icons";

type TrustItem = {
  label: string;
  sub: string;
  icon: React.ReactNode;
};

const ITEMS: TrustItem[] = [
  {
    label: "ارسال سریع",
    sub: "سراسر کشور",
    icon: <BrandIcon name="shipping" size={22} />,
  },
  {
    label: "ضمانت اصالت",
    sub: "تضمین کیفیت کالا",
    icon: <BrandIcon name="authenticity" size={22} />,
  },
  {
    label: "پشتیبانی",
    sub: "پاسخگوی شما هستیم",
    icon: <BrandIcon name="support" size={22} />,
  },
  {
    label: "پرداخت امن",
    sub: "درگاه معتبر بانکی",
    icon: <BrandIcon name="payment" size={22} />,
  },
];

export default function TrustBar() {
  return (
    <Container maxWidth="lg" sx={{ px: { xs: 1.5, sm: 2 }, my: { xs: 3, md: 5 } }}>
      <Box
        role="list"
        aria-label="مزیت‌های خرید از طب احمدی"
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "repeat(2, 1fr)", md: "repeat(4, 1fr)" },
          border: 1,
          borderColor: "divider",
          borderRadius: { xs: 3, sm: 4 },
          bgcolor: "background.paper",
          overflow: "hidden",
          py: { xs: 0, sm: 0.75 },
          px: { xs: 0, sm: 0.75 },
        }}
      >
        {ITEMS.map((item, index) => (
          <Stack
            key={item.label}
            role="listitem"
            direction={{ xs: "row", md: "column" }}
            alignItems="center"
            justifyContent="center"
            spacing={{ xs: 1.25, md: 0.5 }}
            sx={{
              minWidth: 0,
              minHeight: { xs: 68, sm: 76 },
              px: { xs: 1.25, sm: 2 },
              py: { xs: 1.25, sm: 1.5 },
              textAlign: { xs: "right", md: "center" },
              color: "text.primary",
              borderInlineEnd: {
                xs: index % 2 === 0 ? "1px solid" : 0,
                md: index < ITEMS.length - 1 ? "1px solid" : 0,
              },
              borderBottom: { xs: index < 2 ? "1px solid" : 0, md: 0 },
              borderColor: "rgba(42, 90, 68, .14)",
            }}
          >
            <Box sx={{ color: "primary.main", display: "flex", flex: "0 0 auto" }}>{item.icon}</Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontSize: { xs: 11.5, sm: 13, md: 14 }, fontWeight: 700, lineHeight: 1.4 }}>
                {item.label}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25, fontSize: { xs: 10, sm: 11 }, lineHeight: 1.45 }}>
                {item.sub}
              </Typography>
            </Box>
          </Stack>
        ))}
      </Box>
    </Container>
  );
}
