"use client";

import { useEffect, useRef } from "react";
import { Box } from "@mui/material";

const ZIBAL_TRUST_SCRIPT = "https://zibal.ir/trust/scripts/zibal-trust-v4.js";

export default function ZibalTrustBadge() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let script: HTMLScriptElement | undefined;

    const keepBadgeInsideContainer = () => {
      const badge = document.getElementById("zibal-trust-badge");
      if (badge && badge.parentElement !== container) {
        container.appendChild(badge);
      }
    };

    const loadBadge = () => {
      if (script) return;
      const existingBadge = document.getElementById("zibal-trust-badge");
      if (existingBadge && existingBadge.parentElement !== container) existingBadge.remove();
      script = document.createElement("script");
      script.id = "zibal-trust-script";
      script.src = ZIBAL_TRUST_SCRIPT;
      script.type = "text/javascript";
      script.async = true;
      script.addEventListener("load", keepBadgeInsideContainer);
      container.appendChild(script);
    };

    const observer = typeof IntersectionObserver === "undefined" ? undefined : new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer?.disconnect();
        loadBadge();
      }
    }, { rootMargin: "200px" });
    if (observer) observer.observe(container);
    else loadBadge();

    return () => {
      observer?.disconnect();
      script?.removeEventListener("load", keepBadgeInsideContainer);
      script?.remove();
      container.querySelector("#zibal-trust-badge")?.remove();
    };
  }, []);

  return (
    <Box
      ref={containerRef}
      id="zibal"
      role="group"
      aria-label="نماد اعتماد پرداخت آنلاین زیبال"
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
        "& > a": {
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          maxWidth: "100%",
          maxHeight: "100%",
        },
        "& > a img": {
          width: "auto",
          height: "76px",
          maxWidth: "100%",
          maxHeight: "76px",
          objectFit: "contain",
          display: "block",
        },
      }}
    />
  );
}
