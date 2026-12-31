namespace MimeshKon.Api.Rooms;

// دادهٔ ثابت بازی روی سرور؛ هم‌خوان با src/js/data.js فرانت.
// کارت‌ها فقط با شماره شناخته می‌شوند (عکس‌ها در assets/memes هستند)؛
// ۲۲۲ کارت دستچین‌شدهٔ معروف بدون جای متن؛ ۲۰۰ بین‌المللی و ۲۲ ایرانی، بررسی تک‌تک.
// قاضی جملهٔ هر راند را خودش می‌نویسد، پس جملهٔ آماده‌ای روی سرور نیست.
public static class GameData
{
    public const int CardCount = 222;
    public const int Rounds = 6;
    // هر راند دست تازهٔ ۱۰ کارته و رندوم داده می‌شود.
    public const int HandSize = 10;
    public const int MaxSentenceLength = 140;
}
