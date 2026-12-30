namespace MimeshKon.Api.Rooms;

public sealed class Player
{
    public required string Id { get; init; }
    public required string Name { get; set; }
    public bool Ready { get; set; }
    public bool Host { get; set; }
    public bool Connected { get; set; } = true;
    public int Score { get; set; }
    public List<int> Hand { get; } = new();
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
}

public static class RoomPhases
{
    public const string Lobby = "lobby";
    // قاضی دارد جملهٔ راند را می‌نویسد؛ بازیکن‌ها منتظرند.
    public const string Writing = "writing";
    public const string Submit = "submit";
    public const string Judging = "judging";
    public const string Result = "result";
    public const string Ended = "ended";
}

// نمای وضعیت اتاق برای یک بازیکن مشخص؛ هر بازیکن فقط دست خودش را می‌بیند
// و تا مرحلهٔ قضاوت، کارت‌های فرستاده‌شده پنهان‌اند (مقدار -۱)؛ در قضاوت صاحب هر کارت معلوم است.
public sealed record PlayerDto(string Id, string Name, bool Ready, bool Host, bool Connected, int Score);

public sealed record WinnerDto(string Owner, int Card);

public sealed record RoomStateDto(
    string Code,
    string Phase,
    IReadOnlyList<PlayerDto> Players,
    string? JudgeId,
    int Round,
    string Sentence,
    IReadOnlyList<int> MyHand,
    IReadOnlyDictionary<string, int> Subs,
    IReadOnlyList<string> SubOrder,
    WinnerDto? Winner,
    string EndMsg);

// نتیجهٔ هر عملیات هاب؛ خطا پیام فارسی آمادهٔ نمایش به بازیکن است.
public sealed record RoomResultDto(bool Ok, string? Error, string? YouId, RoomStateDto? State)
{
    public static RoomResultDto Fail(string error) => new(false, error, null, null);
}
