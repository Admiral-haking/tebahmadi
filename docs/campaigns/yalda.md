# Yalda reading
The local JSON array follows [Ganjoor's Hafez ghazals](https://ganjoor.net/hafez/ghazal), sourceName ویکی‌درج. For each n from 1 through 495 the import checked fullUrl against /hafez/ghazal/shN in https://api.ganjoor.net/api/ganjoor/poem/{2129+n} and retained only trimmed verses[].text in source order. No commentary or audio imported. These are digital source numbers. Printed edition correspondence, independent textual review and commercial clearance remain open. See [Ganjoor FAQ](https://ganjoor.net/faq).

Reflections use four original motif prompts and a general fallback. They are not individual scholarly interpretations. Copy, share and PNG include only the number, poem and attribution.

The fortune endpoint checks the active edition fingerprint on every request.
Verified public text is cached per process for up to two editions, with
concurrent loads shared. A live request also checks the fingerprint against
the approved edition. Editorial settings and reading limits are evaluated
separately and are not cached with the text.

The admin campaign editor can configure the gift reveal copy, homepage banner,
banner link label, floating button and optional reading limit per browser visitor. The limit is
stored as a hashed random visitor token and scoped to the campaign version.
Reading a poem never grants a reward. The reveal opens the existing cart, where
the server evaluates actual eligibility and selection. When the administrator
enables «دسترسی به مزایای جشنواره پس از دریافت فال و ورود», an authenticated
customer must first bind a server-issued reading to their account. The reading
is scoped to the immutable campaign version and expires at campaign end.
Only a hashed random token is stored; the browser receives an HttpOnly cookie.
The same account can retry safely, and public catalog pricing is disallowed for
this configuration. Provision the `fortune_account_once` and
`fortune_reading_expiry` indexes with `scripts/campaign-indexes.mjs` before
enabling the option. Checkout remains the authority for all benefits. Preview
never creates a reading token or account binding.

Public Yalda requires an enabled, in-period, funded yalda campaign with gift
copy, the existing checkout feature flag and a supported MongoDB topology.
The admin must also record the edition and evidence of commercial reuse rights
under «تأیید حقوق انتشار اشعار». Clearance applies to the SHA-256 fingerprint
of the local corpus and becomes invalid when the corpus changes. The system
records the administrator's assertion and reference. It cannot establish
legal rights independently. Until rights are verified, keep approval off.
Preview requires an administrator and never issues rewards or records visits.
No campaign or clearance is activated by deployment.

The screenshots in `docs/campaigns/screenshots` show an authenticated local
preview using an isolated database. They do not demonstrate a live promotion.

The updated artwork is an original generated still life, delivered as 720px and
1440px WebP assets. The interactive book remains a separate CSS element. See the
[desktop](yalda-art-1440.png) and [mobile](yalda-art-390.png) local previews.

در ویرایشگر جشنواره، بخش «ظاهر، تصویر و صدای یلدا» رنگ‌ها، تصویر گالری،
پویانمایی و کنترل صدای محیط را تنظیم می‌کند. صدا پیش‌فرض خاموش است و تنها با
انتخاب بازدیدکننده پخش می‌شود. رنگ‌های کم‌کنتراست و تصویر خارج از گالری هنگام
انتشار پذیرفته نمی‌شوند. پویانمایی ترجیح کاهش حرکت دستگاه را نیز رعایت می‌کند.

مدیر می‌تواند تا ۱۲ تنوع را در بخش «محصولات برگزیده یلدا» انتخاب و مرتب کند.
صفحه فقط تنوع‌های فعال و موجود را با قیمت‌گذاری جاری فروشگاه نشان می‌دهد.
پیوند هر کارت همان تنوع را در صفحه محصول باز می‌کند. در صورت ناموجود شدن کالا،
کارت آن نمایش داده نمی‌شود.

## Gift artwork and page information

The gift reveal uses two original AI-generated decorative frames, encoded as
480px and 900px WebP files under `public/images/yalda-gift-*`. The closed
frame loads lazily. The open frame is requested on reveal and fades in after
loading. Reduced-motion mode removes the transition. A CSS gift box remains
available if both image sources fail. These images do not depict a promised
product. Actual eligibility is evaluated in the cart.

The appearance editor can independently replace the table, closed gift and
open gift frames with gallery images. Publication validates all selected
gallery references. The page information editor stores plain-text terms and
FAQ entries in the versioned definition. Only configured entries are shown.
Public pages offer a canonical share link. Preview pages do not offer it.

Image creation used the built-in image generation tool. The first prompt
requested an original premium Persian Yalda gift box, burgundy and antique
gold Persian floral illumination, emerald silk ribbon, woven textiles,
pomegranate seeds, medicinal herbs, candlelight, realistic cinematic
lighting, no text or logos, landscape 3:2. The second prompt edited that
frame to show the lid open with warm parchment tissue, matching composition
and lighting, no products or text. Both final frames are included in the
repository as optimized WebP files.

Verified local preview screenshots
[mobile](screenshots/yalda-gift-art-mobile.png) and
[desktop](screenshots/yalda-gift-art-desktop.png). The browser test only captures
screenshots when `E2E_CAPTURE_DIR` is explicitly set.

Built-in image generation prompts

1. Create an original high-end Persian Yalda Night campaign illustration for an Iranian herbal wellness e-commerce website, landscape 3:2. A closed luxurious deep burgundy and antique gold gift box with elaborate restrained Persian floral illumination and miniature-painting-inspired gold arabesques on its lid, tied with emerald silk ribbon, resting on rich woven Persian textiles. Surround with a few natural ruby pomegranate seeds, delicate dried medicinal herbs and warm candlelight. Cinematic chiaroscuro, tactile realistic paper and silk, dark midnight navy and pomegranate burgundy surroundings, warm antique gold highlights, refined sophisticated Iranian art direction. Composition centered, box fully visible with breathing room, richly detailed yet uncluttered, striking photographic realism with subtle traditional Persian miniature ornamentation. No lettering, no text, no logos, no people. Designed as a standalone decorative product image for a gift reveal.
2. Edit this exact Persian Yalda gift box photograph into a matching second frame. Keep the camera, composition, tablecloth, candlelight, herbs, pomegranates and lighting as close as possible to the original. The ornate burgundy and gold box is now open, its lid lifted and tilted gently behind the box, the emerald ribbon loosened on the textile. Inside is soft warm golden light reflecting off pale parchment tissue paper with a tiny scattering of fine gold dust. Do not include products, writing, letters, logos, people, or extra boxes. Retain premium photographic realism and detailed Persian floral ornamentation. Landscape 3:2.

## Managed editions

Administrators can edit and import a sourced poetry corpus as a private draft.
Publishing requires an explicit commercial-rights assertion and reference for
that exact version. The active corpus and its clearance are updated atomically.
This does not enable a campaign. Per-poem settings are scoped to the corpus
fingerprint, so a changed edition does not inherit unrelated interpretations.
The bundled Ganjoor edition remains the default until an administrator publishes
a managed edition. Rights and textual authenticity still require human review.
