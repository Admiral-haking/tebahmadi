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
    <Container
      maxWidth="lg"
      sx={{ px: { xs: 1.5, sm: 2 }, mt: { xs: 3, md: 4 }, mb: { xs: 2, md: 3 } }}
    >
      <Box
        dir="rtl"
        role="list"
        aria-label="مزیت‌های خرید از طب احمدی"
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" },
          border: "1px solid",
          borderColor: "divider",
          borderRadius: { xs: 3, md: 4 },
          bgcolor: "background.paper",
          overflow: "hidden",
        }}
      >
        {ITEMS.map((item, index) => (
          <Stack
            key={item.label}
            component="div"
            role="listitem"
            direction={{ xs: "row", md: "column" }}
            alignItems="center"
            justifyContent="center"
            spacing={{ xs: 1, sm: 1.25, md: 0.6 }}
            sx={{
              minWidth: 0,
              minHeight: { xs: 76, sm: 76, md: 96 },
              px: { xs: 1.25, sm: 2, md: 1.5 },
              py: { xs: 1, sm: 1.25, md: 1.5 },
              textAlign: { xs: "right", md: "center" },
              color: "text.primary",
              borderInlineStart: {
                xs: index % 2 === 1 ? "1px solid" : "none",
                md: index > 0 ? "1px solid" : "none",
              },
              borderTop: { xs: index > 1 ? "1px solid" : "none", md: "none" },
              borderColor: "divider",
            }}
          >
            <Box sx={{ color: "primary.main", display: "flex", flex: "0 0 auto", "& svg": { width: { xs: 22, sm: 24 }, height: { xs: 22, sm: 24 } } }}>
              {item.icon}
            </Box>
            <Stack spacing={0.2} sx={{ minWidth: 0 }}>
              <Typography sx={{ fontSize: { xs: 12.5, sm: 14 }, fontWeight: 750, lineHeight: 1.4 }}>
                {item.label}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: { xs: 10.5, sm: 11.5 }, lineHeight: 1.45 }}>
                {item.sub}
              </Typography>
            </Stack>
          </Stack>
        ))}
      </Box>
    </Container>
  );
}
