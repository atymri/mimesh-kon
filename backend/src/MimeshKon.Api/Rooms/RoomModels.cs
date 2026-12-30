namespace MimeshKon.Api.Rooms;

public sealed class Player
{
    public required string Id { get; init; }
    public required string Name { get; set; }
    public bool Ready { get; set; }
    public bool Host { get; set; }
    public bool Connected { get; set; } = true;
}

public sealed class Room
{
    public required string Code { get; init; }
    public string Phase { get; set; } = RoomPhases.Lobby;
    public List<Player> Players { get; } = new();
    public DateTimeOffset LastActivityUtc { get; set; }
}

public static class RoomPhases
{
    public const string Lobby = "lobby";
    public const string Started = "started";
}

// نمای وضعیت اتاق که به همهٔ بازیکن‌های اتاق فرستاده می‌شود.
public sealed record PlayerDto(string Id, string Name, bool Ready, bool Host, bool Connected);

public sealed record RoomStateDto(string Code, string Phase, IReadOnlyList<PlayerDto> Players);

// نتیجهٔ هر عملیات هاب؛ خطا پیام فارسی آمادهٔ نمایش به بازیکن است.
public sealed record RoomResultDto(bool Ok, string? Error, string? YouId, RoomStateDto? State)
{
    public static RoomResultDto Fail(string error) => new(false, error, null, null);
}
