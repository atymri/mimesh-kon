using System.Security.Cryptography;

namespace MimeshKon.Api.Rooms;

// منطق خالص اتاق‌ها؛ بدون SignalR و بدون شبکه تا با تست واحد پوشش داده شود.
// وضعیت فقط در حافظه است (پلن رایگان ۲۵۶ مگابایت رم، تک اینستنس).
// همهٔ عملیات زیر یک قفل انجام می‌شوند؛ تعداد اتاق‌ها کم است و سادگی مهم‌تر از موازی‌سازی است.
public sealed class RoomService
{
    public const int MaxPlayers = 6;
    public const int MinPlayersToStart = 3;
    public const int MaxRooms = 500;
    private static readonly TimeSpan IdleRoomLifetime = TimeSpan.FromHours(2);

    private readonly object _gate = new();
    private readonly Dictionary<string, Room> _roomsByCode = new();
    private readonly Dictionary<string, string> _roomCodeByPlayerId = new();
    private readonly Func<string> _newCode;
    private readonly Func<DateTimeOffset> _now;

    public RoomService(Func<string>? newCode = null, Func<DateTimeOffset>? now = null)
    {
        _newCode = newCode ?? (() => RandomNumberGenerator.GetInt32(1000, 10000).ToString());
        _now = now ?? (() => DateTimeOffset.UtcNow);
    }

    public RoomResultDto CreateRoom(string playerId, string? name)
    {
        var cleanName = CleanName(name);
        if (cleanName is null)
            return RoomResultDto.Fail("اول اسمت رو بنویس.");

        lock (_gate)
        {
            RemovePlayerLocked(playerId);
            SweepIdleRoomsLocked();
            if (_roomsByCode.Count >= MaxRooms)
                return RoomResultDto.Fail("سرور شلوغه، چند دقیقه دیگه دوباره بزن.");

            string code;
            var tries = 0;
            do
            {
                code = _newCode();
                tries++;
            } while (_roomsByCode.ContainsKey(code) && tries < 50);
            if (_roomsByCode.ContainsKey(code))
                return RoomResultDto.Fail("اتاق ساخته نشد، دوباره بزن.");

            var room = new Room { Code = code, LastActivityUtc = _now() };
            room.Players.Add(new Player { Id = playerId, Name = cleanName, Ready = true, Host = true });
            _roomsByCode[code] = room;
            _roomCodeByPlayerId[playerId] = code;
            return Ok(playerId, room);
        }
    }

    public RoomResultDto JoinRoom(string playerId, string? code, string? name)
    {
        var cleanName = CleanName(name);
        if (cleanName is null)
            return RoomResultDto.Fail("اول اسمت رو بنویس.");
        var cleanCode = (code ?? "").Trim();
        if (cleanCode.Length != 4 || !cleanCode.All(char.IsDigit))
            return RoomResultDto.Fail("کد اتاق چهار رقمه.");

        lock (_gate)
        {
            if (!_roomsByCode.TryGetValue(cleanCode, out var room))
                return RoomResultDto.Fail("اتاقی با این کد پیدا نشد. کد رو چک کن و دوباره بزن.");
            if (room.Phase != RoomPhases.Lobby)
                return RoomResultDto.Fail("بازی شروع شده، نمی‌تونی وسطش بیای.");
            if (room.Players.Count(p => p.Connected) >= MaxPlayers)
                return RoomResultDto.Fail("اتاق پره.");

            RemovePlayerLocked(playerId);
            room.Players.Add(new Player { Id = playerId, Name = cleanName });
            room.LastActivityUtc = _now();
            _roomCodeByPlayerId[playerId] = cleanCode;
            return Ok(playerId, room);
        }
    }

    // آماده‌بودن را برمی‌گرداند؛ خروجی وضعیت تازهٔ اتاق برای پخش به همه است.
    public RoomStateDto? ToggleReady(string playerId)
    {
        lock (_gate)
        {
            if (!TryGetRoomLocked(playerId, out var room)) return null;
            var player = room.Players.FirstOrDefault(p => p.Id == playerId);
            if (player is null || room.Phase != RoomPhases.Lobby) return null;
            player.Ready = !player.Ready;
            room.LastActivityUtc = _now();
            return StateOf(room);
        }
    }

    public RoomResultDto StartGame(string playerId)
    {
        lock (_gate)
        {
            if (!TryGetRoomLocked(playerId, out var room))
                return RoomResultDto.Fail("اتاق پیدا نشد، برگرد خونه و دوباره وارد شو.");
            var player = room.Players.FirstOrDefault(p => p.Id == playerId);
            if (player is null || !player.Host)
                return RoomResultDto.Fail("فقط میزبان می‌تونه بازی رو شروع کنه.");
            if (room.Phase != RoomPhases.Lobby)
                return RoomResultDto.Fail("بازی قبلاً شروع شده.");

            var connected = room.Players.Where(p => p.Connected).ToList();
            if (connected.Count < MinPlayersToStart)
                return RoomResultDto.Fail($"برای شروع حداقل {MinPlayersToStart} نفر لازمه.");
            if (!connected.All(p => p.Ready))
                return RoomResultDto.Fail("همه باید آماده باشن تا بازی شروع بشه.");

            // فاز ۱: شروع فقط وضعیت اتاق را عوض می‌کند؛ دورهای بازی فاز ۲ است.
            room.Phase = RoomPhases.Started;
            room.LastActivityUtc = _now();
            return Ok(playerId, room);
        }
    }

    // ترک داوطلبانه یا قطع اتصال. اگر اتاقی باقی ماند وضعیت تازه‌اش برمی‌گردد تا به بقیه پخش شود.
    public (string? RoomCode, RoomStateDto? State) RemovePlayer(string playerId)
    {
        lock (_gate)
        {
            return RemovePlayerLocked(playerId);
        }
    }

    public RoomStateDto? StateForPlayer(string playerId)
    {
        lock (_gate)
        {
            return TryGetRoomLocked(playerId, out var room) ? StateOf(room) : null;
        }
    }

    private (string? RoomCode, RoomStateDto? State) RemovePlayerLocked(string playerId)
    {
        if (!_roomCodeByPlayerId.TryGetValue(playerId, out var code))
            return (null, null);
        _roomCodeByPlayerId.Remove(playerId);
        if (!_roomsByCode.TryGetValue(code, out var room))
            return (null, null);

        var player = room.Players.FirstOrDefault(p => p.Id == playerId);
        if (player is null)
            return (code, StateOf(room));

        if (room.Phase == RoomPhases.Lobby)
        {
            var wasHost = player.Host;
            room.Players.Remove(player);
            if (wasHost && room.Players.Count > 0)
            {
                // میزبان رفت؛ نفر بعدی میزبان می‌شود تا اتاق بی‌صاحب نماند.
                room.Players[0].Host = true;
                room.Players[0].Ready = true;
            }
        }
        else
        {
            player.Connected = false;
        }

        room.LastActivityUtc = _now();
        if (room.Players.All(p => !p.Connected))
        {
            _roomsByCode.Remove(code);
            return (code, null);
        }
        return (code, StateOf(room));
    }

    private bool TryGetRoomLocked(string playerId, out Room room)
    {
        room = null!;
        return _roomCodeByPlayerId.TryGetValue(playerId, out var code)
               && _roomsByCode.TryGetValue(code, out room!);
    }

    private void SweepIdleRoomsLocked()
    {
        var cutoff = _now() - IdleRoomLifetime;
        var idle = _roomsByCode.Values
            .Where(r => r.LastActivityUtc < cutoff)
            .Select(r => r.Code)
            .ToList();
        foreach (var code in idle)
        {
            foreach (var player in _roomsByCode[code].Players)
                _roomCodeByPlayerId.Remove(player.Id);
            _roomsByCode.Remove(code);
        }
    }

    private static string? CleanName(string? name)
    {
        var clean = (name ?? "").Trim();
        if (clean.Length == 0) return null;
        return clean.Length > 20 ? clean[..20] : clean;
    }

    private static RoomResultDto Ok(string playerId, Room room) =>
        new(true, null, playerId, StateOf(room));

    private static RoomStateDto StateOf(Room room) => new(
        room.Code,
        room.Phase,
        room.Players
            .Select(p => new PlayerDto(p.Id, p.Name, p.Ready, p.Host, p.Connected))
            .ToList());
}
