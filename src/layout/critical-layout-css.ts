/**
 * Inline-safe layout rules for the storefront chrome.
 *
 * The full MUI/Emotion styles remain the source of truth. These rules only
 * keep the desktop and mobile headers arranged while streamed MUI styles load.
 */
export const criticalLayoutCss = `
  *, *::before, *::after { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; min-width: 0; overflow-x: hidden; }
  @media (max-width: 899px) {
    html[dir="rtl"] .teb-cart-container, html[dir="rtl"] .teb-store-container { padding-inline: 16px; }
  }

  .teb-desktop-header { display: none; }
  .teb-mobile-header {
    display: flex;
    flex-direction: column;
    position: sticky;
    top: 0;
    z-index: 1100;
    width: 100%;
    min-width: 0;
    background: rgba(255, 255, 255, .97);
    border-bottom: 1px solid #dee0d0;
  }
  html[dir="rtl"] .teb-mobile-header__row {
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr) 44px auto;
    align-items: center;
    width: 100%;
    min-width: 0;
    gap: 8px;
    padding: 8px 12px 4px;
    direction: rtl;
  }
  .teb-mobile-header__menu, .teb-mobile-header__favorite {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    color: #285d47;
    border-radius: 12px;
  }
  .teb-mobile-header__menu button {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 4px;
    border: 0;
    background: transparent;
    color: #285d47;
  }
  .teb-mobile-header__favorite, .teb-mobile-header__account {
    border: 1px solid #d3e1d5;
    background: #f3f7f1;
    text-decoration: none;
  }
  html[dir="rtl"] .teb-mobile-header__row .teb-mobile-header__account {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    padding: 0 10px;
    border: 1px solid #d3e1d5;
    border-radius: 12px;
    background: #f3f7f1;
    color: #285d47;
  }
  .teb-mobile-header__search-wrap { padding: 4px 12px 10px; min-width: 0; }
  .teb-mobile-header__row a:focus-visible, .teb-mobile-header__row button:focus-visible {
    outline: 2px solid #397354;
    outline-offset: 2px;
  }
  @media (max-width: 340px) {
    html[dir="rtl"] .teb-mobile-header__row { gap: 5px; padding-inline: 8px; grid-template-columns: 44px minmax(0, 1fr) 44px 44px; }
    html[dir="rtl"] .teb-mobile-header__row .teb-mobile-header__account { width: 44px; padding: 0; }
    .teb-mobile-header__account-label { display: none; }
    .teb-mobile-header__search-wrap { padding-inline: 8px; }
    .teb-mobile-header__logo a { gap: 5px !important; }
  }
  .teb-header-search {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    min-height: 48px;
    padding: 4px 12px;
    border: 1px solid #d3e1d5;
    border-radius: 14px;
    background: #f3f7f1;
    color: #2a5a44;
    transition: border-color .16s ease, box-shadow .16s ease, background-color .16s ease;
  }
  .teb-header-search:focus-within {
    border-color: #568369;
    background: #fff;
    box-shadow: 0 0 0 3px rgba(42,90,68,.12);
  }
  .teb-header-search__label {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0,0,0,0);
    white-space: nowrap;
    border: 0;
  }
  .teb-header-search > svg { flex: 0 0 21px; }
  .teb-header-search input {
    flex: 1 1 auto;
    width: 100%;
    min-width: 0;
    padding: 8px 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: #263d30;
    font: inherit;
    font-size: 15px;
    text-align: start;
  }
  .teb-header-search input::placeholder { color: #647568; opacity: 1; }
  .teb-header-search button {
    flex: 0 0 auto;
    min-height: 36px;
    padding: 0 14px;
    border: 0;
    border-radius: 10px;
    background: #e0ece0;
    color: #28523d;
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
  }
  .teb-header-search button:hover { background: #d3e5d5; }
  .teb-mobile-header__search { width: 100%; }
  .teb-mobile-header__logo {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    min-width: 0;
    overflow: hidden;
  }
  .teb-mobile-header__logo a { max-width: 100%; }
  .teb-mobile-header__logo a > span { overflow: hidden; text-overflow: ellipsis; }
  .teb-mobile-header__info {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-width: 0;
    min-height: 44px;
    padding: 6px 8px;
    overflow: hidden;
    border-top: 1px solid #dee0d0;
    color: #285d47;
  }
  .teb-mobile-header__info p {
    min-width: 0;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: center;
    font-size: 12px;
  }

  .teb-announcement {
    position: relative;
    isolation: isolate;
    display: flex;
    align-items: center;
    width: 100%;
    min-height: 58px;
    overflow: hidden;
    background: #193d2e;
    color: #fff;
    border-bottom: 1px solid #c5a059;
  }
  html[dir="rtl"] .teb-announcement__container { width: 100%; min-width: 0; margin: 0 auto; padding: 0 12px; }
  html[dir="rtl"] .teb-announcement__inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-width: 0;
    gap: 12px;
    min-height: 56px;
    padding: 4px 0;
  }
  html[dir="rtl"] .teb-announcement__content {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    flex: 1 1 auto;
    min-width: 0;
    gap: 12px;
    direction: rtl;
  }
  .teb-announcement__ornament {
    display: inline-flex;
    align-items: flex-start;
    justify-content: center;
    flex: 0 0 38px;
    width: 38px;
    height: 48px;
    transform-origin: 50% 8px;
    animation: teb-yalda-sway 5.5s ease-in-out infinite;
    filter: drop-shadow(0 3px 4px rgba(0, 0, 0, .22));
  }
  .teb-announcement__ornament svg {
    display: block;
    width: 36px;
    height: 46px;
    overflow: visible;
  }
  .teb-announcement__copy {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    min-width: 0;
    gap: 1px;
    direction: rtl;
    text-align: right;
  }
  .teb-announcement__eyebrow {
    display: block;
    color: #efd28f;
    font-size: 10px;
    font-weight: 700;
    line-height: 1.35;
  }
  .teb-announcement__text {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: right;
    font-size: 12px;
    line-height: 1.6;
  }
  .teb-announcement__link {
    display: none;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    min-height: 36px;
    padding: 4px 12px;
    border: 1px solid #c5a059;
    border-radius: 8px;
    background: #c5a059;
    color: #193d2e;
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
    text-decoration: none;
    transition: background-color .16s ease, transform .16s ease;
  }
  .teb-announcement__link:hover {
    background: #dec27d;
    transform: translateY(-1px);
  }
  .teb-announcement__link:focus-visible {
    outline: 2px solid #fff;
    outline-offset: 3px;
  }
  .teb-announcement__close {
    display: grid;
    place-items: center;
    flex: 0 0 32px;
    width: 32px;
    height: 32px;
    min-width: 32px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: rgba(255,255,255,.78);
  }
  .teb-announcement__close:focus-visible { outline: 2px solid #f5dda0; outline-offset: 1px; }
  @keyframes teb-yalda-sway {
    0%, 100% { transform: rotate(-2deg); }
    50% { transform: rotate(2deg); }
  }
  @media (min-width: 380px) {
    .teb-announcement__link { display: inline-flex; }
  }
  @media (max-width: 599px) {
    .teb-announcement { min-height: 44px; }
    html[dir="rtl"] .teb-announcement__inner { min-height: 44px; padding: 2px 0; gap: 8px; }
    html[dir="rtl"] .teb-announcement__content { gap: 8px; }
    .teb-announcement__ornament { flex: 0 0 24px; width: 24px; height: 32px; align-items: center; }
    .teb-announcement__ornament svg { width: 24px; height: 32px; }
    .teb-announcement__copy { justify-content: center; }
    .teb-announcement__eyebrow { display: none; }
    .teb-announcement__text { font-size: 12px; line-height: 1.6; }
    .teb-announcement__close { flex-basis: 36px; width: 36px; height: 36px; }
  }
  @media (max-width: 379px) {
    html[dir="rtl"] .teb-announcement__inner { gap: 5px; }
    html[dir="rtl"] .teb-announcement__content { gap: 7px; }
    .teb-announcement__text { font-size: 11px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .teb-announcement__ornament { animation: none; }
    .teb-announcement__link { transition: none; }
  }

  .teb-app-shell { min-height: 100vh; min-width: 0; overflow-x: hidden; }
  .teb-app-main { min-width: 0; padding-bottom: calc(84px + env(safe-area-inset-bottom)); }
  .teb-mobile-bottom-nav {
    display: block;
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 1200;
    background: rgba(255, 255, 255, .96);
    border-top: 1px solid #dee0d0;
    padding-bottom: env(safe-area-inset-bottom);
  }

  @media (min-width: 900px) {
    .teb-desktop-header {
      display: block;
      position: sticky;
      top: 0;
      z-index: 1100;
      width: 100%;
      background: rgba(255,255,255,.97);
      border-bottom: 1px solid #dee0d0;
    }
    html[dir="rtl"] .teb-desktop-header__container {
      width: min(1200px, calc(100% - 32px));
      max-width: 1200px;
      margin-inline: auto;
      padding-inline: 16px;
    }
    .teb-desktop-header__primary,
    .teb-desktop-header__secondary,
    .teb-desktop-header__info,
    .teb-desktop-menu {
      display: flex;
      flex-direction: row;
      align-items: center;
    }
    .teb-desktop-header__primary {
      display: grid;
      grid-template-columns: auto minmax(180px, 1fr) auto;
      align-items: center;
      gap: clamp(12px, 2.2vw, 32px);
      min-height: 88px;
      min-width: 0;
      padding-block: 12px;
      direction: rtl;
    }
    .teb-desktop-header__brand-nav,
    .teb-desktop-header__actions {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .teb-desktop-header__brand-nav { gap: 18px; }
    .teb-desktop-header__actions { gap: 8px; }
    .teb-desktop-header__search { max-width: 460px; width: 100%; justify-self: center; }
    .teb-desktop-categories,
    .teb-header-action {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 auto;
      min-height: 46px;
      padding: 0 12px;
      gap: 8px;
      border: 1px solid #d4e1d4;
      border-radius: 12px;
      background: #f6f8f2;
      color: #28543e;
      font: inherit;
      font-size: 14px;
      font-weight: 700;
      line-height: 1.4;
      text-decoration: none;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color .16s ease, border-color .16s ease, box-shadow .16s ease;
    }
    .teb-desktop-categories { background: #2a5a44; border-color: #2a5a44; color: #fff; }
    .teb-desktop-categories:hover, .teb-desktop-categories[aria-expanded="true"] { background: #214936; }
    .teb-desktop-categories svg, .teb-header-action svg { flex: 0 0 auto; }
    .teb-desktop-categories[aria-expanded="true"] > svg:last-child { transform: rotate(180deg); }
    .teb-header-action:hover { background: #e9f1e7; border-color: #b7cfba; }
    .teb-header-action--account { background: #e4eee2; border-color: #c9dbc9; }
    .teb-header-action__icon { display: inline-flex; align-items: center; justify-content: center; position: relative; flex: 0 0 auto; }
    .teb-header-action__label { overflow: hidden; text-overflow: ellipsis; max-width: 140px; }
    .teb-header-cart-count {
      position: absolute;
      inset-block-start: -8px;
      inset-inline-end: -9px;
      min-width: 17px;
      height: 17px;
      padding-inline: 3px;
      display: grid;
      place-items: center;
      border-radius: 20px;
      background: #a54a4c;
      color: white;
      font-size: 10px;
      line-height: 1;
    }
    .teb-header-action:focus-visible, .teb-desktop-categories:focus-visible, .teb-header-search button:focus-visible {
      outline: 2px solid #397354;
      outline-offset: 3px;
    }
    .teb-desktop-header__secondary {
      min-height: 62px;
      padding-block: 8px;
      justify-content: space-between;
      gap: 16px;
      border-top: 1px solid #e1e7db;
    }
    .teb-desktop-header__info {
      gap: 9px;
      min-width: 0;
      padding: 4px 8px 4px 12px;
      border: 1px solid #dce8da;
      border-radius: 12px;
      background: linear-gradient(110deg, #f8faf4, #edf5ee);
      color: #28563f;
      white-space: nowrap;
    }
    .teb-desktop-header__info-icon {
      display: grid;
      place-items: center;
      flex: 0 0 30px;
      width: 30px;
      height: 30px;
      border-radius: 9px;
      background: #dcebe0;
      color: #285d47;
    }
    .teb-desktop-header__info-label { font-size: 13px; font-weight: 500; }
    .teb-desktop-header__duration {
      padding: 4px 9px;
      border: 1px solid #d7e5d7;
      border-radius: 8px;
      background: #fff;
      color: #234e3a;
      font-size: 13px;
      line-height: 1.6;
      font-weight: 700;
    }
    .teb-desktop-menu { gap: 4px; }
    .teb-desktop-menu a {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      min-height: 40px;
      padding: 0 12px;
      border: 1px solid transparent;
      border-radius: 10px;
      color: #33463b;
      font-size: 14px;
      font-weight: 600;
      line-height: 1.5;
      text-decoration: none;
      white-space: nowrap;
      transition: background-color .16s ease, color .16s ease, border-color .16s ease;
    }
    .teb-desktop-menu a svg { flex: 0 0 auto; color: #537561; }
    .teb-desktop-menu a:hover,
    .teb-desktop-menu a[aria-current="page"] {
      border-color: #d5e5d6;
      background: #edf5ed;
      color: #234e3a;
    }
    .teb-desktop-menu a[aria-current="page"] svg { color: #285d47; }
    .teb-desktop-menu a:focus-visible { outline: 2px solid #397354; outline-offset: 2px; }
    .teb-mobile-header, .teb-mobile-bottom-nav { display: none; }
    .teb-app-main { padding-bottom: 32px; }
    .teb-announcement__link { display: inline-flex; }
  }

  @media (min-width: 900px) and (max-width: 1199px) {
    .teb-desktop-header__primary { gap: 12px; }
    .teb-desktop-header__brand-nav { gap: 10px; }
    .teb-desktop-header__actions { gap: 6px; }
    .teb-header-action, .teb-desktop-categories { padding-inline: 10px; gap: 6px; }
    .teb-header-action__label--wide { display: none; }
    .teb-desktop-menu a { padding-inline: 8px; gap: 5px; font-size: 13px; }
    .teb-desktop-header__secondary { gap: 8px; }
  }

  @media (min-width: 900px) and (max-width: 1020px) {
    .teb-desktop-header__support .teb-header-action__label { display: none; }
  }

  @media (min-width: 600px) {
    html[dir="rtl"] .teb-announcement__container { padding: 0 20px; }
  }

  @media (prefers-reduced-motion: reduce) {
    .teb-desktop-menu a, .teb-header-action, .teb-desktop-categories, .teb-header-search { transition: none; }
  }
`;
