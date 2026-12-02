"use server";

import React from "react";
import { Box, Container, Divider, Stack, Typography } from "@mui/material";
import Grid from "@mui/material/Grid";
import Link from "next/link";
import Script from "next/script";

import Logo from "@/components/logo";
import { BRAND } from "@/config/brand";
import { loadSiteInfo } from "@/lib/cache";
import Socials from "../components/socials";

const quickLinks = [
  { href: "/store", label: "فروشگاه" },
  { href: "/orders", label: "پیگیری سفارش" },
  { href: "/cart", label: "سبد خرید" },
  { href: "/auth", label: "حساب کاربری" },
];

const contentLinks = [
  { href: "/blog", label: "دانشنامه" },
  { href: "/page/about", label: "درباره طب احمدی" },
  { href: "/page/terms", label: "شرایط خرید" },
  { href: "/page/privacy", label: "حریم خصوصی" },
];

export default async function Footer() {
  const siteInfo = await loadSiteInfo();
  const appName = siteInfo?.appName ?? BRAND.name;
  const phones = siteInfo?.phones?.filter((phone) => phone.number?.trim()) ?? [];
  const addresses = siteInfo?.addresses ?? [];
  const socials = siteInfo?.socials ?? [];
  const bio = siteInfo?.bio ?? siteInfo?.description ?? BRAND.bio;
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
    <Box component="footer" sx={{ mt: { xs: 5, md: 8 }, bgcolor: "rgba(42, 90, 68, .055)", borderTop: "1px solid", borderColor: "divider" }}>
      <Container maxWidth="lg" sx={{ px: { xs: 2, sm: 3 }, py: { xs: 4, md: 6 } }}>
        <Grid container spacing={{ xs: 4, md: 3 }}>
          <Grid size={{ xs: 12, md: 4 }}>
            <Stack gap={2} alignItems="flex-start">
              <Logo size={52} showName />
              <Typography color="text.secondary" sx={{ lineHeight: 2, maxWidth: 420, fontSize: 14 }}>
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
            <Stack gap={1.5} alignItems="flex-start">
              <Typography fontWeight={700}>ارتباط با طب احمدی</Typography>
              {phones.length > 0 ? phones.map((phone, index) => (
                <Typography
                  key={`${phone.number}-${index}`}
                  component="a"
                  href={`tel:${phone.number.replace(/\s+/g, "")}`}
                  dir="ltr"
                  sx={{ color: "primary.main", fontWeight: 700 }}
                >
                  {phone.label ? `${phone.label}: ` : ""}{phone.number}
                </Typography>
              )) : (
                <Typography component={Link} href="/page/contact" color="text.secondary">
                  مشاهده راه‌های ارتباطی و ثبت تیکت
                </Typography>
              )}
              {addresses.map((item, index) => (
                <Typography key={`${item.address}-${index}`} variant="body2" color="text.secondary" sx={{ lineHeight: 1.9 }}>
                  {item.label ? `${item.label}: ` : ""}{item.address}
                </Typography>
              ))}
              <TrustBadges enamadImageSrc={enamadImageSrc} enamadLink={enamadLink} />
            </Stack>
          </Grid>
        </Grid>

        <Divider sx={{ my: 3 }} />
        <Stack direction={{ xs: "column", sm: "row" }} gap={1} justifyContent="space-between" alignItems={{ xs: "flex-start", sm: "center" }}>
          <Typography variant="caption" color="text.secondary">
            © {new Date().getFullYear()} {appName} — تمامی حقوق محفوظ است.
          </Typography>
          <Typography variant="caption" color="text.secondary">
            اصالت طبیعت، عیار تندرستی
          </Typography>
        </Stack>
      </Container>
    </Box>
  );
}

function TrustBadges({ enamadImageSrc, enamadLink }: { enamadImageSrc: string | null; enamadLink: string }) {
  const badgeFrameSx = {
    width: 96,
    height: 96,
    flex: "0 0 96px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: 2,
    bgcolor: "#fff",
    border: "1px solid",
    borderColor: "divider",
    p: 0.5,
    "& img": {
      display: "block",
      width: "88px",
      height: "88px",
      maxWidth: "100%",
      maxHeight: "100%",
      objectFit: "contain",
    },
  } as const;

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
        gap: 1.5,
        flexWrap: "wrap",
        minWidth: 0,
      }}
    >
      {enamadImageSrc ? (
        <Box sx={badgeFrameSx}>
          <Link href={enamadLink} target="_blank" referrerPolicy="origin" aria-label="نماد اعتماد الکترونیکی طب احمدی">
            <Box
              component="img"
              src={enamadImageSrc}
              alt="نماد اعتماد الکترونیکی طب احمدی"
              width={88}
              height={88}
              loading="lazy"
            />
          </Link>
        </Box>
      ) : null}

      <Box
        id="zibal"
        aria-label="نماد اعتماد پرداخت آنلاین زیبال"
        sx={{
          ...badgeFrameSx,
          "& > a": {
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            maxWidth: "100%",
            maxHeight: "100%",
          },
          "& > a img": {
            width: "auto",
            height: "85px",
            maxWidth: "100%",
            maxHeight: "88px",
            objectFit: "contain",
          },
        }}
      >
        <Script
          id="zibal-trust-script"
          src="https://zibal.ir/trust/scripts/zibal-trust-v4.js"
          type="text/javascript"
          strategy="afterInteractive"
        />
      </Box>
    </Box>
  );
}

function FooterLinks({ title, items }: { title: string; items: Array<{ href: string; label: string }> }) {
  return (
    <Stack gap={1.25} alignItems="flex-start">
      <Typography fontWeight={700} sx={{ mb: 0.5 }}>{title}</Typography>
      {items.map((item) => (
        <Typography key={item.href} component={Link} href={item.href} variant="body2" color="text.secondary" sx={{ "&:hover": { color: "primary.main" } }}>
          {item.label}
        </Typography>
      ))}
    </Stack>
  );
}
