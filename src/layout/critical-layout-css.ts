/**
 * Inline-safe layout rules for the storefront chrome.
 *
 * The full MUI/Emotion styles remain the source of truth. These rules only
 * keep the desktop and mobile headers arranged while streamed MUI styles load.
 */
export const criticalLayoutCss = `
  *, *::before, *::after { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; min-width: 0; overflow-x: hidden; }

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
  .teb-mobile-header__row {
    display: flex;
    flex-direction: row;
    align-items: center;
    width: 100%;
    min-width: 0;
    gap: 8px;
    padding: 8px;
    direction: rtl;
  }
  .teb-mobile-header__menu {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    flex: 0 0 40px;
    width: 40px;
    height: 40px;
  }
  .teb-mobile-header__menu button {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    padding: 4px;
    border: 0;
    background: transparent;
    color: #285d47;
  }
  .teb-mobile-header__search {
    flex: 1 1 auto;
    width: auto;
    min-width: 0;
    max-width: none;
  }
  .teb-mobile-header__search form { width: 100%; min-width: 0; margin: 0; }
  .teb-mobile-header__search form > div {
    display: flex;
    align-items: center;
    width: 100%;
    min-width: 0;
    gap: 6px;
    padding: 2px 8px;
    overflow: hidden;
    border-radius: 12px;
    border: 1px solid #dce5d8;
    background: #f7f9f5;
  }
  .teb-mobile-header__search input {
    width: 100%;
    min-width: 0;
    border: 0;
    outline: 0;
    background: transparent;
    font: inherit;
    text-align: right;
  }
  .teb-mobile-header__logo {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex: 0 0 auto;
    min-width: 40px;
  }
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
    display: flex;
    align-items: center;
    width: 100%;
    min-height: 38px;
    overflow: hidden;
    background: #171b12;
    color: #fff;
  }
  .teb-announcement__container { width: 100%; min-width: 0; margin: 0 auto; padding: 0 12px; }
  .teb-announcement__inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-width: 0;
    gap: 8px;
    min-height: 36px;
    padding: 4px 0;
  }
  .teb-announcement__content {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 1 1 auto;
    min-width: 0;
    gap: 8px;
  }
  .teb-announcement__text {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: center;
    font-size: 11px;
    line-height: 1.6;
  }
  .teb-announcement__link {
    display: none;
    flex: 0 0 auto;
    padding: 3px 10px;
    border: 1px solid rgba(255, 255, 255, .35);
    border-radius: 999px;
    color: #fff;
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
  }
  .teb-announcement__close {
    display: grid;
    place-items: center;
    flex: 0 0 28px;
    width: 28px;
    height: 28px;
    min-width: 28px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: rgba(255,255,255,.78);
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
    .teb-desktop-header__container {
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
      min-height: 94px;
      gap: 12px;
      white-space: nowrap;
    }
    .teb-desktop-header__spacer { flex: 1 1 auto; }
    .teb-desktop-header__search {
      flex: 0 1 350px;
      width: 350px;
      min-width: 170px;
      max-width: 350px;
    }
    .teb-desktop-header__search form,
    .teb-desktop-header__search__field {
      display: flex;
      width: 100%;
      min-width: 0;
      margin: 0;
    }
    .teb-desktop-header__search__field {
      flex-direction: row;
      align-items: center;
      gap: 10px;
      min-height: 48px;
      padding: 4px 12px;
      overflow: hidden;
      border: 1px solid #dce5d8;
      border-radius: 14px;
      background: rgba(255,255,255,.92);
      color: #285d47;
    }
    .teb-desktop-header__search__field input {
      flex: 1 1 auto;
      width: 100%;
      min-width: 0;
      padding: 8px;
      border: 0;
      outline: 0;
      background: transparent;
      text-align: right;
      font: inherit;
    }
    .teb-desktop-header__search__field > svg { flex: 0 0 24px; width: 24px; height: 24px; }
    .teb-desktop-categories,
    .teb-desktop-header__support,
    .teb-desktop-account,
    .teb-desktop-cart {
      display: inline-flex;
      flex: 0 0 auto;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 0 14px;
      border: 1px solid #d5e0d3;
      border-radius: 12px;
      background: #f7f8f2;
      color: #234f3d;
      font: inherit;
      font-size: 13px;
      font-weight: 700;
      line-height: 1.4;
      text-decoration: none;
      white-space: nowrap;
    }
    .teb-desktop-categories { min-height: 48px; background: #285d47; color: #fff; }
    .teb-desktop-categories svg { width: 19px; height: 19px; flex: 0 0 auto; }
    .teb-desktop-header__support { min-height: 48px; }
    .teb-desktop-cart { width: 44px; height: 44px; padding: 0; }
    .teb-desktop-cart-placeholder { display: block; flex: 0 0 44px; width: 44px; height: 44px; }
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
    .teb-desktop-header__primary { gap: 8px; }
    .teb-desktop-header__search { flex-basis: 210px; width: 210px; }
    .teb-desktop-header__support { padding-inline: 10px; }
    .teb-desktop-menu a { padding-inline: 8px; gap: 5px; font-size: 13px; }
    .teb-desktop-header__secondary { gap: 8px; }
  }

  @media (prefers-reduced-motion: reduce) {
    .teb-desktop-menu a { transition: none; }
  }
`;
