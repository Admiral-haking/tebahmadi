# Yalda reading
The local JSON array follows [Ganjoor's Hafez ghazals](https://ganjoor.net/hafez/ghazal), sourceName ویکی‌درج. For each n from 1 through 495 the import checked fullUrl against /hafez/ghazal/shN in https://api.ganjoor.net/api/ganjoor/poem/{2129+n} and retained only trimmed verses[].text in source order. No commentary or audio imported. These are digital source numbers. Printed edition correspondence, independent textual review and commercial clearance remain open. See [Ganjoor FAQ](https://ganjoor.net/faq).

Reflections use four original motif prompts and a general fallback. They are not individual scholarly interpretations. Copy, share and PNG include only the number, poem and attribution.

The admin campaign editor can configure the gift reveal copy, homepage banner,
banner link label, floating button and optional reading limit per browser visitor. The limit is
stored as a hashed random visitor token and scoped to the campaign version.
Reading a poem never grants a reward. The reveal opens the existing cart, where
the server evaluates actual eligibility and selection.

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
