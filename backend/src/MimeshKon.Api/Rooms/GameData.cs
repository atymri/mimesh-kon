namespace MimeshKon.Api.Rooms;

// دادهٔ ثابت بازی روی سرور؛ هم‌خوان با src/js/data.js فرانت.
// کارت‌ها فقط با شماره شناخته می‌شوند (عکس‌ها در assets/memes هستند)؛
// ۶۸ کارت تمیز بدون جای متن، از صد میم پرکاربرد Imgflip و بررسی تک‌تک.
// قاضی جملهٔ هر راند را خودش می‌نویسد، پس جملهٔ آماده‌ای روی سرور نیست.
public static class GameData
{
    public const int CardCount = 68;
    public const int Rounds = 6;
    // دست با ۱۰ کارت شروع می‌شود و پر نمی‌شود: راند ۱ ده کارت، راند ۶ پنج کارت.
    public const int HandSize = 10;
    public const int MaxSentenceLength = 140;
}
