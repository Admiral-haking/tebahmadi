import React from "react";
import { Box, Container, Divider, Stack, Typography } from "@mui/material";
import Grid from "@mui/material/Grid";
import Link from "next/link";

import Logo from "@/components/logo";
import { BRAND } from "@/config/brand";
import type { loadSiteInfo } from "@/lib/cache";
import Socials from "../components/socials";
import ZibalTrustBadge from "./zibal-trust-badge";
import EnamadTrustBadge from "./enamad-trust-badge";
import { normalizePersianText } from "@/lib/format";

const quickLinks = [
  { href: "/store", label: "فروشگاه" },
  { href: "/orders", label: "پیگیری سفارش" },
  { href: "/cart", label: "سبد خرید" },
  { href: "/auth", label: "ورود با شماره همراه" },
];

const contentLinks = [
  { href: "/blog", label: "دانشنامه" },
  { href: "/page/about", label: "درباره طب احمدی" },
  { href: "/page/terms", label: "شرایط خرید" },
  { href: "/page/privacy", label: "حریم خصوصی" },
];

export default function Footer({ siteInfo }: { siteInfo: Awaited<ReturnType<typeof loadSiteInfo>> }) {
  const appName = normalizePersianText(siteInfo?.appName ?? BRAND.name).trim();
  const phones = siteInfo?.phones?.filter((phone) => phone.number?.trim()) ?? [];
  const addresses = siteInfo?.addresses ?? [];
  const socials = siteInfo?.socials ?? [];
  const bio = normalizePersianText(siteInfo?.bio ?? siteInfo?.description ?? BRAND.bio).trim();
  const customData = siteInfo?.customData ?? {};
  const enamadCode = typeof customData.enamad === "string" ? customData.enamad.trim() : "";
  const enamadLink = typeof customData.enamadLink === "string" ? customData.enamadLink.trim() : "";

  let enamadImageSrc: string | null = null;
  try {
    const parsed = new URL(enamadLink);
    const id = parsed.hostname === "trustseal.enamad.ir" ? parsed.searchParams.get("id") : null;
    if (id && enamadCode) {
      enamadImageSrc = `https://trustseal.enamad.ir/logo.aspx?id=${encodeURIComponent(id)}&Code=${encodeURIComponent(enamadCode)}`;
    }
  } catch {
    enamadImageSrc = null;
  }

  return (
    <Box
      component="footer"
      dir="rtl"
      sx={{
        mt: { xs: 1, md: 2 },
        bgcolor: "rgba(42, 90, 68, .055)",
        borderTop: "1px solid",
        borderColor: "divider",
      }}
    >
      <Container maxWidth="lg" sx={{ px: { xs: 2, sm: 3 }, pt: { xs: 3.5, md: 5 }, pb: { xs: 12, md: 5 } }}>
        <Grid container columnSpacing={{ xs: 2, md: 4 }} rowSpacing={{ xs: 3.5, md: 0 }} alignItems="flex-start">
          <Grid size={{ xs: 12, md: 4 }}>
            <Stack gap={{ xs: 1.25, md: 1.5 }} alignItems="flex-start">
              <Logo size={48} showName />
              <Typography color="text.secondary" sx={{ lineHeight: 1.9, maxWidth: 410, fontSize: { xs: 13, sm: 13.5, md: 14 } }}>
                {bio}
              </Typography>
              <Socials links={socials} />
            </Stack>
          </Grid>

          <Grid size={{ xs: 6, md: 2 }}>
            <FooterLinks title="دسترسی سریع" items={quickLinks} />
          </Grid>
          <Grid size={{ xs: 6, md: 2 }}>
            <FooterLinks title="راهنمای خرید" items={contentLinks} />
          </Grid>

          <Grid size={{ xs: 12, md: 4 }}>
            <Stack gap={1.25} alignItems="flex-start" sx={{ minWidth: 0 }}>
              <Typography component="h2" sx={{ fontSize: 14.5, fontWeight: 800, lineHeight: 1.5 }}>
                ارتباط با طب احمدی
              </Typography>
              {phones.length > 0 ? phones.map((phone, index) => (
                <Box
                  key={`${phone.number}-${index}`}
                  component="a"
                  href={`tel:${phone.number.replace(/\s+/g, "")}`}
                  dir="rtl"
                  sx={{
                    display: "inline-flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    columnGap: 0.75,
                    rowGap: 0.25,
                    minHeight: 38,
                    maxWidth: "100%",
                    px: 1.25,
                    borderRadius: 2,
                    bgcolor: "rgba(42, 90, 68, .07)",
                    color: "primary.main",
                    fontSize: { xs: 13, sm: 13.5 },
                    fontWeight: 750,
                    textDecoration: "none",
                    transition: "background-color 160ms ease, color 160ms ease",
                    "&:hover": { bgcolor: "rgba(42, 90, 68, .12)" },
                    "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
                  }}
                >
                  {phone.label ? <span>{phone.label}</span> : null}
                  <span dir="ltr">{phone.number}</span>
                </Box>
              )) : (
                <Typography component={Link} href="/page/contact" color="text.secondary">
                  مشاهده راه‌های ارتباطی و ثبت تیکت
                </Typography>
              )}
              {addresses.map((item, index) => (
                <Typography key={`${item.address}-${index}`} variant="body2" color="text.secondary" sx={{ lineHeight: 1.8, fontSize: { xs: 12.5, sm: 13 } }}>
                  {item.label ? `${item.label}: ` : ""}{item.address}
                </Typography>
              ))}
              <TrustBadges enamadImageSrc={enamadImageSrc} enamadLink={enamadLink} />
            </Stack>
          </Grid>
        </Grid>

        <Divider sx={{ my: { xs: 2.25, md: 2.75 } }} />
        <Stack direction={{ xs: "column", sm: "row" }} gap={{ xs: 0.5, sm: 1.5 }} justifyContent="space-between" alignItems={{ xs: "flex-start", sm: "center" }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontSize: 12 }}>
            © {new Date().getFullYear()} {appName} — تمامی حقوق محفوظ است.
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ fontSize: 12 }}>
            اصالت طبیعت، عیار تندرستی
          </Typography>
        </Stack>
      </Container>
    </Box>
  );
}

function TrustBadges({ enamadImageSrc, enamadLink }: { enamadImageSrc: string | null; enamadLink: string }) {
  return (
    <Box
      component="section"
      aria-label="نمادهای اعتماد و پرداخت"
      sx={{
        width: "100%",
        mt: 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "flex-start",
        gap: 1.25,
        flexWrap: "wrap",
        minWidth: 0,
      }}
    >
      {enamadImageSrc ? (
        <EnamadTrustBadge imageSrc={enamadImageSrc} href={enamadLink} />
      ) : null}

      <ZibalTrustBadge />
    </Box>
  );
}

function FooterLinks({ title, items }: { title: string; items: Array<{ href: string; label: string }> }) {
  return (
    <Box component="nav" aria-label={title} sx={{ minWidth: 0 }}>
      <Typography component="h2" sx={{ mb: 1, fontSize: 14.5, fontWeight: 800, lineHeight: 1.5 }}>
        {title}
      </Typography>
      <Stack gap={0.25} alignItems="flex-start">
        {items.map((item) => (
          <Typography
            key={item.href}
            component={Link}
            href={item.href}
            variant="body2"
            color="text.secondary"
            sx={{
              display: "inline-flex",
              alignItems: "center",
              width: "100%",
              minHeight: 44,
              maxWidth: "100%",
              px: 1,
              py: 0.5,
              borderRadius: 1.5,
              fontSize: { xs: 13, sm: 13.5 },
              lineHeight: 1.45,
              textDecoration: "none",
              transition: "color 160ms ease, background-color 160ms ease",
              "&:hover": { color: "primary.main", bgcolor: "rgba(42, 90, 68, .06)", textDecoration: "underline", textUnderlineOffset: "3px" },
              "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
            }}
          >
            {item.label}
          </Typography>
        ))}
      </Stack>
    </Box>
  );
}
