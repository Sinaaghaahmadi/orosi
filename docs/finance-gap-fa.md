# ممیزی پیش از تغییر هسته مالی ارسی

مبنای بررسی، مدل‌های apps/api/prisma/schema.prisma، مسیرهای apps/api/src، صفحه‌های apps/panel و شاخه اصلی در ۷ دی ۱۴۰۵ است. شاخه‌های باز جدا حساب شده‌اند. وضعیت، پوشش سورس را نشان می‌دهد. سلامت اجرا نیازمند تست است.

|شناسه|حوزه|شاهد مدل، مسیر یا صفحه|وضعیت|شکاف یا نیاز به آزمون|
|---|---|---|---|---|
|FIN-01|تطبیق|Payment.bankReference / payments|ناقص|ورود بانکی و تأیید مستقل|
|FIN-02|خزانه|JournalLine.fund / funds / ledger|ناقص|حساب‌های متعدد و انتقال|
|FIN-03|مطالبات|Statement / dues / Clearance|ناقص|سن بدهی و تقسیط|
|FIN-04|بودجه|Expense|غایب|نسخه مصوب و تعهد|
|FIN-05|تأیید|Approval / expenses|ناقص|بازبینی تغییر ذی‌نفع|
|FIN-06|شارژ|journal/charges.service / console/charges / PR24|ناقص|روزشمار|
|FIN-07|اعتبار|JournalLine.receivable|ناقص|تخصیص اعتبار|
|FIN-08|مدارک|EvidenceFile / expenses|ناقص|OCR|
|FIN-09|دفتر|JournalEntry / ledger / console/close|ناقص|تراز تجمیعی|
|FIN-10|درآمد|Booking / contracts|ناقص|تفکیک ودیعه و درآمد|
|FIN-11|پرتفوی|Membership / buildings / PR26|ناقص|تجمیع مالی مجاز|
|FIN-12|مجامع|PollVote / polls|ناقص|پیوند مصوبه با پرداخت|
|FIN-13|شفافیت|owner-view / statements|ناقص|اعتراض و SLA|
|FIN-14|دستیار|—|غایب|هشدار مستدل|
|FIN-15|پیش‌بینی|—|غایب|تحلیل حساسیت|
|FIN-16|درگاه|Payment / payments|وابسته|وابسته به سند درگاه آزمایشی|
|FIN-17|تجاری|Contract / ParkingSpot|ناقص|ضریب کاربری و CAM|
|FIN-18|قرارداد|Contract / contracts|ناقص|تقسیم روزشمار|