import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded";
import CampaignOutlined from "@mui/icons-material/CampaignOutlined";
import ChatBubbleOutlineRounded from "@mui/icons-material/ChatBubbleOutlineRounded";
import Instagram from "@mui/icons-material/Instagram";
import SendRounded from "@mui/icons-material/SendRounded";
import { Box, Button, Container, Stack, Typography } from "@mui/material";
import { TEB_COLORS } from "@/theme/tokens";

export interface SiteSocialLink {
  platform?: string | null;
  url?: string | null;
}

export interface VisibleSocialLink {
  platform: string;
  url: string;
  label: string;
}

const PLATFORM_LABELS: Record<string, string> = {
  telegram: "کانال تلگرام",
  instagram: "پیج اینستاگرام",
  baleh: "کانال بله",
  whatsapp: "واتساپ",
  eeta: "ایتا",
  rubika: "روبیکا",
  youtube: "یوتیوب",
  twitter: "توییتر",
  x: "شبکه ایکس",
  facebook: "فیس‌بوک",
  digikala: "فروشگاه دیجی‌کالا",
  torob: "فروشگاه ترب",
};

function isSafeSocialUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function getVisibleSocialLinks(
  socials: readonly SiteSocialLink[] | null | undefined,
): VisibleSocialLink[] {
  const seen = new Set<string>();

  return (socials ?? []).flatMap((social) => {
    const platform = social.platform?.trim().toLowerCase() ?? "";
    const url = social.url?.trim() ?? "";
    const label = PLATFORM_LABELS[platform];

    if (!label || !url || !isSafeSocialUrl(url) || seen.has(platform)) {
      return [];
    }

    seen.add(platform);
    return [{ platform, url, label }];
  });
}

function PlatformIcon({ platform }: { platform: string }) {
  if (platform === "telegram") {
    return <SendRounded fontSize="small" aria-hidden />;
  }
  if (platform === "instagram") {
    return <Instagram fontSize="small" aria-hidden />;
  }
  if (platform === "baleh" || platform === "eeta" || platform === "rubika") {
    return <ChatBubbleOutlineRounded fontSize="small" aria-hidden />;
  }
  return <CampaignOutlined fontSize="small" aria-hidden />;
}

export default function SocialFollowBanner({
  links,
  brandName = "طب احمدی",
}: {
  links?: readonly SiteSocialLink[] | null;
  brandName?: string;
}) {
  const visibleLinks = getVisibleSocialLinks(links);

  if (visibleLinks.length === 0) {
    return null;
  }

  return (
    <Container maxWidth="lg" sx={{ px: { xs: 1.5, sm: 2 }, my: { xs: 2.5, md: 4 } }}>
      <Box
        component="section"
        aria-labelledby="social-follow-banner-title"
        dir="rtl"
        sx={{
          position: "relative",
          isolation: "isolate",
          overflow: "hidden",
          display: "grid",
          gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1.2fr) minmax(280px, .8fr)" },
          alignItems: "center",
          gap: { xs: 2.25, md: 4 },
          border: "1px solid rgba(197,160,89,.34)",
          borderRadius: { xs: 2.5, sm: 3 },
          background: `linear-gradient(115deg, ${TEB_COLORS.primaryDark} 0%, ${TEB_COLORS.primary} 72%, #326b50 100%)`,
          color: "#fff",
          px: { xs: 2, sm: 3, md: 4 },
          py: { xs: 2.5, sm: 3, md: 3.25 },
          boxShadow: "0 18px 42px rgba(33,73,54,.14)",
          "&::before": {
            content: '""',
            position: "absolute",
            zIndex: -1,
            width: { xs: 190, md: 280 },
            height: { xs: 190, md: 280 },
            insetInlineEnd: { xs: -105, md: -115 },
            top: { xs: -125, md: -175 },
            border: "1px solid rgba(255,255,255,.12)",
            borderRadius: "50%",
            boxShadow: "0 0 0 24px rgba(255,255,255,.035), 0 0 0 48px rgba(255,255,255,.025)",
            pointerEvents: "none",
          },
        }}
      >
        <Stack direction="row" alignItems="flex-start" spacing={{ xs: 1.5, sm: 2 }} sx={{ minWidth: 0, position: "relative" }}>
          <Box
            aria-hidden="true"
            sx={{
              width: { xs: 42, sm: 48 },
              height: { xs: 42, sm: 48 },
              flexShrink: 0,
              display: "grid",
              placeItems: "center",
              borderRadius: "15px",
              color: TEB_COLORS.gold,
              bgcolor: "rgba(255,255,255,.09)",
              border: "1px solid rgba(255,255,255,.13)",
            }}
          >
            <CampaignOutlined sx={{ fontSize: { xs: 24, sm: 27 } }} />
          </Box>
          <Stack spacing={0.5} sx={{ minWidth: 0 }}>
            <Typography component="span" sx={{ color: TEB_COLORS.gold, fontSize: { xs: 11, sm: 12 }, fontWeight: 700, lineHeight: 1.5 }}>
              همراه طب احمدی در شبکه‌های اجتماعی
            </Typography>
            <Typography
              id="social-follow-banner-title"
              component="h2"
              sx={{ color: "#fff", fontSize: { xs: 16, sm: 18 }, fontWeight: 800, lineHeight: 1.65 }}
            >
              تازه‌های {brandName.trim() || "طب احمدی"} را دنبال کنید
            </Typography>
            <Typography component="p" sx={{ m: 0, color: "rgba(255,255,255,.78)", fontSize: { xs: 12, sm: 13 }, lineHeight: 1.8 }}>
              از تخفیف‌ها و موجودشدن محصولات زودتر باخبر شوید.
            </Typography>
          </Stack>
        </Stack>

        <Box
          sx={{
            position: "relative",
            display: "grid",
            gridTemplateColumns: { xs: `repeat(${Math.min(visibleLinks.length, 2)}, minmax(0, 1fr))`, sm: "repeat(auto-fit, minmax(min(100%, 165px), 1fr))" },
            gap: 1,
            width: { xs: "100%", md: "auto" },
            justifyContent: { xs: "stretch", md: "start" },
            minWidth: 0,
          }}
        >
          {visibleLinks.map((social) => (
            <Button
              key={`${social.platform}-${social.url}`}
              component="a"
              href={social.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`بازکردن ${social.label} در زبانهٔ جدید`}
              variant="outlined"
              startIcon={<PlatformIcon platform={social.platform} />}
              endIcon={<OpenInNewRounded sx={{ fontSize: "16px !important" }} aria-hidden />}
              sx={{
                minWidth: 0,
                minHeight: 48,
                borderRadius: "14px",
                borderColor: "rgba(255,255,255,.36)",
                bgcolor: "rgba(255,255,255,.08)",
                color: "#fff",
                px: { xs: 1, sm: 1.5 },
                py: 0.75,
                fontSize: { xs: 11, sm: 12 },
                fontWeight: 700,
                whiteSpace: { xs: "normal", sm: "nowrap" },
                lineHeight: 1.4,
                "& .MuiButton-startIcon, & .MuiButton-endIcon": { color: TEB_COLORS.gold },
                "&:hover": { borderColor: TEB_COLORS.gold, bgcolor: "rgba(255,255,255,.15)" },
                "&:focus-visible": { outline: `3px solid ${TEB_COLORS.gold}`, outlineOffset: 2 },
              }}
            >
              {social.label}
            </Button>
          ))}
        </Box>
      </Box>
    </Container>
  );
}
