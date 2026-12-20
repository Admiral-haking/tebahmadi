"use client";

import { useState } from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Link from "next/link";

type EnamadTrustBadgeProps = {
  imageSrc: string;
  href: string;
};

export default function EnamadTrustBadge({ imageSrc, href }: EnamadTrustBadgeProps) {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <Box
      sx={{
        width: 88,
        height: 88,
        flex: "0 0 88px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        borderRadius: 1.75,
        bgcolor: "#fff",
        border: "1px solid",
        borderColor: "divider",
        p: 0.75,
      }}
    >
      <Link
        href={href}
        target="_blank"
        referrerPolicy="origin"
        aria-label="مشاهدهٔ نماد اعتماد الکترونیکی طب احمدی"
        style={{
          width: "100%",
          height: "100%",
          display: "grid",
          placeItems: "center",
          textDecoration: "none",
        }}
      >
        {imageFailed ? (
          <Box sx={{ textAlign: "center", px: 0.25 }}>
            <Typography component="span" sx={{ display: "block", color: "primary.main", fontSize: 12, fontWeight: 800, lineHeight: 1.4 }}>
              نماد اعتماد
            </Typography>
            <Typography component="span" sx={{ display: "block", mt: 0.5, color: "text.secondary", fontSize: 9.5, lineHeight: 1.45 }}>
              مشاهدهٔ اعتبار
            </Typography>
          </Box>
        ) : (
          <Box
            component="img"
            src={imageSrc}
            alt=""
            width={76}
            height={76}
            loading="lazy"
            onError={() => setImageFailed(true)}
            sx={{ display: "block", width: 76, height: 76, maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
          />
        )}
      </Link>
    </Box>
  );
}
