namespace MimeshKon.Api.Rooms;

public sealed class Player
{
    // Id شناسهٔ اتصال SignalR است و با وصل شدن دوباره عوض می‌شود؛ UserId حساب کاربری ثابت است.
    public required string Id { get; set; }
    public required string UserId { get; init; }
    public required string Name { get; set; }
    public string Username { get; set; } = "";
    public string? AvatarUrl { get; set; }
    public bool Ready { get; set; }
    public bool Host { get; set; }
    public bool Connected { get; set; } = true;
    // لحظهٔ قطع اتصال؛ تا پایان مهلت بازگشت، جای بازیکن در اتاق نگه داشته می‌شود.
    public DateTimeOffset? DisconnectedAtUtc { get; set; }
    public int Score { get; set; }
    public List<int> Hand { get; } = new();
    // کارت‌هایی که در همین بازی به این بازیکن داده شده‌اند تا دست تازه تا جای ممکن تکراری نباشد.
    public HashSet<int> SeenCards { get; } = new();
    // بازیکن خودکار «بازی سریع»؛ به فرانت فرستاده نمی‌شود.
    public bool IsBot { get; init; }
}

public sealed class Room
{
    public required string Code { get; init; }
    public string Phase { get; set; } = RoomPhases.Lobby;
    public List<Player> Players { get; } = new();
    public DateTimeOffset LastActivityUtc { get; set; }

    // وضعیت بازی (فاز ۲)؛ مرجع همهٔ این‌ها سرور است.
    public string? JudgeId { get; set; }
    public int Round { get; set; }
    public string Sentence { get; set; } = "";
    public List<int> Deck { get; set; } = new();
    public Dictionary<string, int> Subs { get; } = new();
    public List<string> SubOrder { get; set; } = new();
    public string? WinnerOwner { get; set; }
    public int? WinnerCard { get; set; }
    public string EndMsg { get; set; } = "";
    // شمارهٔ ترتیبی هر نمای وضعیت؛ فرانت پیام دیررسیدهٔ قدیمی را دور می‌اندازد.
    public long StateSeq { get; set; }
    // لحظهٔ ورود به نتیجه تا هیچ تایمری نتیجهٔ قاضی را زود رد نکند.
    public DateTimeOffset? ResultSinceUtc { get; set; }

    // حالت جمله: بازیکنا یعنی قاضی می‌نویسد؛ آماده یعنی از سه جملهٔ بازی انتخاب می‌کند.
    public string SentenceMode { get; init; } = SentenceModes.Players;
    public List<int> SentenceDeck { get; set; } = new();
    public List<int> SentenceOptions { get; set; } = new();

    // «بازی سریع»: بقیهٔ بازیکن‌ها خودکارند و یکی‌یکی وارد می‌شوند.
    public bool Quick { get; init; }
    public int QuickTarget { get; set; }
    public List<int> QuickPersonas { get; set; } = new();
}

public static class SentenceModes
{
    public const string Players = "players";
    public const string Ready = "ready";
}

public static class RoomPhases
{
    // بازی سریع: بازیکن‌ها دارند یکی‌یکی وارد می‌شوند.
    public const string Searching = "searching";
    public const string Lobby = "lobby";
    // قاضی دارد جملهٔ راند را می‌نویسد؛ بازیکن‌ها منتظرند.
    public const string Writing = "writing";
    public const string Submit = "submit";
    public const string Judging = "judging";
    public const string Result = "result";
    public const string Ended = "ended";
}

// نمای وضعیت اتاق برای یک بازیکن مشخص؛ هر بازیکن فقط دست خودش را می‌بیند.
// در قضاوت کارت‌ها برای قاضی ناشناس‌اند و صاحبشان اصلاً به او فرستاده نمی‌شود؛
// بازیکن‌ها صاحب هر کارت را می‌بینند تا بدانند هر کارت را چه کسی فرستاده.
public sealed record PlayerDto(string Id, string Name, string Username,
    string? AvatarUrl, bool Ready, bool Host, bool Connected, int Score);

public sealed record WinnerDto(string Owner, int Card);
public sealed record JudgingCardDto(int Slot, int Card, string? Owner);

public sealed record RoomStateDto(
    string Code,
    string Phase,
    IReadOnlyList<PlayerDto> Players,
    string? JudgeId,
    int Round,
    string Sentence,
    IReadOnlyList<int> MyHand,
    IReadOnlyList<string> Submitted,
    IReadOnlyList<JudgingCardDto> JudgingCards,
    WinnerDto? Winner,
    string EndMsg,
    bool Quick = false,
    long Seq = 0,
    string SentenceMode = SentenceModes.Players,
    IReadOnlyList<string>? SentenceOptions = null);

// هویت بازیکن از حساب کاربری می‌آید، نه از متن ارسالی فرانت.
public sealed record PlayerIdentity(string UserId, string Name, string Username, string? AvatarUrl);

// نتیجهٔ هر عملیات هاب؛ خطا پیام فارسی آمادهٔ نمایش به بازیکن است.
public sealed record RoomResultDto(bool Ok, string? Error, string? YouId, RoomStateDto? State)
{
    public static RoomResultDto Fail(string error) => new(false, error, null, null);
}
