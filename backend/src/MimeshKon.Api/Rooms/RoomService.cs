using System.Security.Cryptography;

namespace MimeshKon.Api.Rooms;

// منطق خالص اتاق و بازی؛ بدون SignalR و بدون شبکه تا با تست واحد پوشش داده شود.
// وضعیت فقط در حافظه است (پلن رایگان ۲۵۶ مگابایت رم، تک اینستنس).
// همهٔ عملیات زیر یک قفل انجام می‌شوند؛ تعداد اتاق‌ها کم است و سادگی مهم‌تر از موازی‌سازی است.
// سرور مرجع بازی است: قاضی، جمله، دست‌ها، کارت‌های فرستاده‌شده و امتیاز همین‌جا نگه داشته می‌شوند
// و هر بازیکن فقط نمای خودش را می‌گیرد (دست خودش؛ کارت بقیه تا مرحلهٔ قضاوت پنهان است).
public sealed class RoomService
{
    public const int MaxPlayers = 6;
    public const int MinPlayersToStart = 3;
    public const int MaxRooms = 500;
    // قطعی کوتاه شبکهٔ موبایل نباید نوبت قاضی را رد کند یا بازی سه‌نفره را تمام کند.
    public static readonly TimeSpan ReconnectGrace = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan IdleRoomLifetime = TimeSpan.FromHours(2);

    private readonly object _gate = new();
    private readonly Dictionary<string, Room> _roomsByCode = new();
    private readonly Dictionary<string, string> _roomCodeByPlayerId = new();
    // تلاش ناموفق ورود با کد، برای هر اتصال: کد چهاررقمی با حدس پشت‌سرهم پیدا نشود.
    private readonly Dictionary<string, (int Count, DateTimeOffset Since)> _joinFails = new();
    private readonly Func<string> _newCode;
    private readonly Func<DateTimeOffset> _now;
    private readonly Func<int, int> _nextInt; // عدد تصادفی در [0, max)

    public RoomService(Func<string>? newCode = null, Func<DateTimeOffset>? now = null,
        Func<int, int>? nextInt = null)
    {
        _newCode = newCode ?? (() => RandomNumberGenerator.GetInt32(1000, 10000).ToString());
        _now = now ?? (() => DateTimeOffset.UtcNow);
        _nextInt = nextInt ?? (max => RandomNumberGenerator.GetInt32(max));
    }

    public RoomResultDto CreateRoom(string playerId, PlayerIdentity identity, string? sentenceMode = null)
    {

        lock (_gate)
        {
            LeaveOtherRoomsLocked(playerId, identity.UserId);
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

            var room = new Room
            {
                Code = code,
                SentenceMode = sentenceMode == SentenceModes.Ready
                    ? SentenceModes.Ready : SentenceModes.Players,
                LastActivityUtc = _now(),
            };
            room.Players.Add(NewPlayer(playerId, identity, ready: true, host: true));
            _roomsByCode[code] = room;
            _roomCodeByPlayerId[playerId] = code;
            return Ok(playerId, room);
        }
    }


    // «بازی سریع»: اتاق با خود کاربر شروع می‌شود و بقیه یکی‌یکی وارد می‌شوند؛
    // ورود پلکانی و آماده‌شدن را QuickStep جلو می‌برد و مدیر پس‌زمینه با تأخیر صدایش می‌زند.
    public RoomResultDto QuickPlay(string playerId, PlayerIdentity identity)
    {
        lock (_gate)
        {
            LeaveOtherRoomsLocked(playerId, identity.UserId);
            SweepIdleRoomsLocked();
            if (_roomsByCode.Count >= MaxRooms)
                return RoomResultDto.Fail("سرور شلوغه، چند دقیقه دیگه دوباره بزن.");
            string code;
            var tries = 0;
            do { code = _newCode(); tries++; } while (_roomsByCode.ContainsKey(code) && tries < 50);
            if (_roomsByCode.ContainsKey(code))
                return RoomResultDto.Fail("بازی شروع نشد، دوباره بزن.");
            var room = new Room
            {
                Code = code,
                Phase = RoomPhases.Searching,
                Quick = true,
                // مجموع ۴ تا ۶ نفر؛ هر دست اندازهٔ اتاق فرق می‌کند.
                // از دید کاربر قاضی جمله را خودش می‌نویسد؛ جملهٔ آماده فقط برای
                // بازیکن‌های خودکار است تا مثل آدم واقعی جمله بیاورند.
                SentenceMode = SentenceModes.Players,
                QuickTarget = 4 + _nextInt(3),
                QuickPersonas = Shuffled(Enumerable.Range(0, QuickData.Personas.Length)),
                LastActivityUtc = _now(),
            };
            room.Players.Add(NewPlayer(playerId, identity, ready: true, host: true));
            _roomsByCode[code] = room;
            _roomCodeByPlayerId[playerId] = code;
            return Ok(playerId, room);
        }
    }

    // یک قدم از بازی سریع: ورود بازیکن، آماده‌شدن، شروع، جمله، کارت، داوری یا راند بعد.
    // تأخیر طبیعی بین قدم‌ها را صدا‌زننده می‌گذارد؛ اینجا فقط خود قدم انجام می‌شود.
    // false یعنی اتاق دیگر نیست یا کاری برای قدم بعدی نیست و حلقه باید بخوابد.
    public bool QuickStep(string code, string? expectedSnapshot = null)
    {
        lock (_gate)
        {
            if (!_roomsByCode.TryGetValue(code, out var room) || !room.Quick)
                return false;
            // اگر بین خواب مدیر و این قدم وضعیت عوض شده، قدم با تأخیر قبلی اجرا نمی‌شود.
            if (expectedSnapshot is not null && SnapshotLocked(room) != expectedSnapshot)
                return false;
            var human = room.Players.FirstOrDefault(p => !p.IsBot);
            if (human is null || !human.Connected)
                return false;
            room.LastActivityUtc = _now();

            switch (room.Phase)
            {
                case RoomPhases.Searching:
                    if (room.Players.Count < room.QuickTarget)
                    {
                        AddQuickPlayerLocked(room);
                    }
                    else
                    {
                        room.Phase = RoomPhases.Lobby;
                    }
                    return true;
                case RoomPhases.Lobby:
                    var waiting = room.Players.Where(p => p.IsBot && !p.Ready).ToList();
                    var notReady = waiting.Count == 0 ? null : waiting[_nextInt(waiting.Count)];
                    if (notReady is not null)
                    {
                        notReady.Ready = true;
                        return true;
                    }
                    var connected = room.Players.Where(p => p.Connected).ToList();
                    if (connected.Count >= MinPlayersToStart && connected.All(p => p.Ready))
                    {
                        StartLocked(room, connected);
                        return true;
                    }
                    return false;
                case RoomPhases.Writing:
                    // وقتی خود کاربر قاضی است، بازی منتظر جملهٔ خودش می‌ماند؛
                    // فقط بازیکن خودکار از جمله‌های آماده یکی می‌آورد.
                    if (!IsBotLocked(room, room.JudgeId)) return false;
                    room.Sentence = NextReadySentenceLocked(room);
                    room.Phase = RoomPhases.Submit;
                    return true;
                case RoomPhases.Submit:
                    var pending = room.Players.Where(p => p.IsBot && p.Connected
                        && p.Id != room.JudgeId && !room.Subs.ContainsKey(p.Id) && p.Hand.Count > 0).ToList();
                    var bot = pending.Count == 0 ? null : pending[_nextInt(pending.Count)];
                    if (bot is null) return false;
                    var card = bot.Hand[_nextInt(bot.Hand.Count)];
                    bot.Hand.Remove(card);
                    room.Subs[bot.Id] = card;
                    MaybeJudgingLocked(room);
                    return true;
                case RoomPhases.Judging:
                    if (!IsBotLocked(room, room.JudgeId) || room.SubOrder.Count == 0) return false;
                    var slot = _nextInt(room.SubOrder.Count);
                    var ownerId = room.SubOrder[slot];
                    room.WinnerOwner = ownerId;
                    room.WinnerCard = room.Subs[ownerId];
                    var winner = room.Players.FirstOrDefault(p => p.Id == ownerId);
                    if (winner is not null) winner.Score++;
                    room.Phase = RoomPhases.Result;
                    room.ResultSinceUtc = _now();
                    return true;
                case RoomPhases.Result:
                    // نتیجه دست‌کم چهار ثانیه می‌ماند؛ قدم زودرس مدیر آن را رد نمی‌کند.
                    if (room.ResultSinceUtc is { } since
                        && _now() - since < TimeSpan.FromSeconds(4))
                        return false;
                    if (room.Round >= GameData.Rounds)
                    {
                        room.Phase = RoomPhases.Ended;
                        room.EndMsg = "";
                    }
                    else
                    {
                        NextRoundLocked(room);
                    }
                    return true;
                default:
                    return false;
            }
        }
    }

    // عکس لحظه‌ای برای مدیر بازی سریع: اگر هنگام خواب مدیر چیزی عوض شد،
    // قدم بعدی با تأخیر تازهٔ همان وضعیت سنجیده می‌شود، نه تأخیر وضعیت قبلی.
    public string? QuickSnapshot(string code)
    {
        lock (_gate)
        {
            if (!_roomsByCode.TryGetValue(code, out var room) || !room.Quick)
                return null;
            return SnapshotLocked(room);
        }
    }

    public bool IsQuickRoom(string code)
    {
        lock (_gate)
        {
            return _roomsByCode.TryGetValue(code, out var room) && room.Quick
                && room.Players.Any(p => !p.IsBot && p.Connected);
        }
    }

    private void AddQuickPlayerLocked(Room room)
    {
        if (room.QuickPersonas.Count == 0)
            room.QuickPersonas = Shuffled(Enumerable.Range(0, QuickData.Personas.Length));
        var persona = QuickData.Personas[room.QuickPersonas[^1]];
        room.QuickPersonas.RemoveAt(room.QuickPersonas.Count - 1);
        // شناسه هم‌قالب شناسهٔ اتصال آدم‌هاست تا از روی قالبش معلوم نشود.
        var id = NewConnectionLikeId();
        room.Players.Add(new Player
        {
            Id = id,
            UserId = Guid.NewGuid().ToString(),
            Name = persona.Name,
            Username = persona.Username,
            AvatarUrl = persona.Avatar,
            IsBot = true,
        });
        _roomCodeByPlayerId[id] = room.Code;
    }

    private int NextReadySentenceIndexLocked(Room room)
    {
        if (room.SentenceDeck.Count == 0)
            room.SentenceDeck = Shuffled(Enumerable.Range(0, QuickData.Sentences.Length));
        var index = room.SentenceDeck[^1];
        room.SentenceDeck.RemoveAt(room.SentenceDeck.Count - 1);
        return index;
    }

    private string NextReadySentenceLocked(Room room) =>
        QuickData.Sentences[NextReadySentenceIndexLocked(room)];

    private void DealSentenceOptionsLocked(Room room)
    {
        room.SentenceOptions.Clear();
        if (room.SentenceMode != SentenceModes.Ready || room.Quick) return;
        for (var i = 0; i < 3; i++)
            room.SentenceOptions.Add(NextReadySentenceIndexLocked(room));
    }

    // قاضی در حالت آماده سه جملهٔ تازه می‌گیرد؛ جمله‌های ردشده در همین دست برنمی‌گردند.
    public RoomResultDto RefreshSentenceOptions(string playerId)
    {
        lock (_gate)
        {
            if (!TryGetRoomLocked(playerId, out var room))
                return RoomResultDto.Fail("اتاق پیدا نشد، برگرد خونه و دوباره وارد شو.");
            if (room.SentenceMode != SentenceModes.Ready || room.Quick
                || room.Phase != RoomPhases.Writing)
                return RoomResultDto.Fail("الان وقت انتخاب جمله نیست.");
            if (playerId != room.JudgeId)
                return RoomResultDto.Fail("فقط قاضی جمله رو انتخاب می‌کنه.");
            DealSentenceOptionsLocked(room);
            room.LastActivityUtc = _now();
            return Ok(playerId, room);
        }
    }

    private static bool IsBotLocked(Room room, string? playerId) =>
        playerId is not null && room.Players.Any(p => p.Id == playerId && p.IsBot);

    private void StartLocked(Room room, List<Player> connected)
    {
        // قاضی راند اول تصادفی است؛ راندهای بعد نوبتی به ترتیب ورود می‌چرخد.
        // قاضی هر راند جمله می‌نویسد، کارت بازی نمی‌کند و در امتیاز همان راند نیست.
        room.JudgeId = connected[_nextInt(connected.Count)].Id;
        foreach (var p in room.Players)
        {
            p.Score = 0;
            p.Hand.Clear();
            p.SeenCards.Clear();
        }
        room.Round = 0;
        room.EndMsg = "";
        room.SentenceDeck.Clear();
        room.SentenceOptions.Clear();
        NextRoundLocked(room, rotateJudge: false);
        room.LastActivityUtc = _now();
    }

    public RoomResultDto JoinRoom(string playerId, string? code, PlayerIdentity identity)
    {
        var cleanCode = (code ?? "").Trim();
        if (cleanCode.Length != 4 || !cleanCode.All(char.IsDigit))
            return RoomResultDto.Fail("کد اتاق چهار رقمه.");

        lock (_gate)
        {
            if (_joinFails.TryGetValue(playerId, out var fails)
                && _now() - fails.Since < TimeSpan.FromMinutes(1) && fails.Count >= 10)
                return RoomResultDto.Fail("زیادی کد اشتباه زدی؛ یه دقیقه صبر کن و دوباره بزن.");
            if (!_roomsByCode.TryGetValue(cleanCode, out var room)
                || (room.Quick && room.Players.All(p => p.UserId != identity.UserId)))
            {
                var now = _now();
                _joinFails[playerId] = _joinFails.TryGetValue(playerId, out var f)
                    && now - f.Since < TimeSpan.FromMinutes(1)
                    ? (f.Count + 1, f.Since) : (1, now);
                return RoomResultDto.Fail("اتاقی با این کد پیدا نشد. کد رو چک کن و دوباره بزن.");
            }
            _joinFails.Remove(playerId);

            // هر حساب فقط در یک اتاق است؛ از اتاق‌های دیگر (حتی با اتصال دیگر) بیرون می‌رود
            // تا بازیکن شبح در اتاق قبلی نماند و یک حساب صدها اتاق نسازد.
            LeaveOtherRoomsLocked(playerId, identity.UserId, exceptCode: cleanCode);
            // همان حساب اگر قبلاً در اتاق بوده، به جای خودش برمی‌گردد (وصل شدن دوباره).
            var existing = room.Players.FirstOrDefault(p => p.UserId == identity.UserId);
            if (existing is not null)
            {
                if (existing.Id != playerId)
                {
                    _roomCodeByPlayerId.Remove(existing.Id);
                    if (room.JudgeId == existing.Id) room.JudgeId = playerId;
                    if (room.Subs.Remove(existing.Id, out var sent)) room.Subs[playerId] = sent;
                    room.SubOrder = room.SubOrder.Select(o => o == existing.Id ? playerId : o).ToList();
                    if (room.WinnerOwner == existing.Id) room.WinnerOwner = playerId;
                    existing.Id = playerId;
                }
                // قاضی قبلی که وسط راند برگشته دست ندارد؛ دست تازه می‌گیرد تا بازی منتظرش نماند.
                if (room.Phase is RoomPhases.Writing or RoomPhases.Submit
                    && existing.Id != room.JudgeId && existing.Hand.Count == 0
                    && !room.Subs.ContainsKey(existing.Id))
                {
                    var fresh = room.Deck.Where(card => !existing.SeenCards.Contains(card))
                        .Take(GameData.HandSize).ToList();
                    if (fresh.Count < GameData.HandSize)
                        fresh.AddRange(room.Deck.Where(card => !fresh.Contains(card))
                            .Take(GameData.HandSize - fresh.Count));
                    foreach (var card in fresh) room.Deck.Remove(card);
                    existing.Hand.AddRange(fresh);
                    existing.SeenCards.UnionWith(fresh);
                }
                existing.Name = identity.Name;
                existing.Username = identity.Username;
                existing.AvatarUrl = identity.AvatarUrl;
                existing.Connected = true;
                existing.DisconnectedAtUtc = null;
                _roomCodeByPlayerId[playerId] = cleanCode;
                room.LastActivityUtc = _now();
                return Ok(playerId, room);
            }
            if (room.Phase != RoomPhases.Lobby)
                return RoomResultDto.Fail("بازی شروع شده، نمی‌تونی وسطش بیای.");
            if (room.Players.Count(p => IsSeatHeldLocked(p)) >= MaxPlayers)
                return RoomResultDto.Fail("اتاق پره.");

            room.Players.Add(NewPlayer(playerId, identity));
            room.LastActivityUtc = _now();
            _roomCodeByPlayerId[playerId] = cleanCode;
            return Ok(playerId, room);
        }
    }

    // آماده‌بودن را برمی‌گرداند؛ کد اتاق برمی‌گردد تا هاب وضعیت تازه را به همه پخش کند.
    public string? ToggleReady(string playerId)
    {
        lock (_gate)
        {
            if (!TryGetRoomLocked(playerId, out var room)) return null;
            var player = room.Players.FirstOrDefault(p => p.Id == playerId);
            if (player is null || room.Phase != RoomPhases.Lobby) return null;
            player.Ready = !player.Ready;
            room.LastActivityUtc = _now();
            return room.Code;
        }
    }

    // شروع بازی: فقط میزبان، حداقل ۳ نفر وصل، همه آماده. هر مانعی پیام فارسی واضح دارد
    // تا زدن «شروع بازی» هیچ‌وقت سکوت نباشد.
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
                return RoomResultDto.Fail(
                    $"هنوز نمی‌شه شروع کرد: برای شروع حداقل {MinPlayersToStart} نفر لازمه و الان {connected.Count} نفر توی اتاقن.");
            var notReady = connected.Where(p => !p.Ready).Select(p => p.Name).ToList();
            if (notReady.Count > 0)
                return RoomResultDto.Fail(
                    $"هنوز نمی‌شه شروع کرد: {string.Join("، ", notReady)} هنوز آماده نیستن. باید «آماده‌ام» بزنن.");

            StartLocked(room, connected);
            return Ok(playerId, room);
        }
    }

    // قاضی جملهٔ هر راند را خودش می‌نویسد و ثبت می‌کند؛ تا آن لحظه بازیکن‌ها منتظرند
    // و صفحهٔ قاضی همان راند ثابت است: نوشتن، ثبت، بعد انتظار برای کارت‌ها و داوری.
    public RoomResultDto SubmitSentence(string playerId, string? text)
    {
        lock (_gate)
        {
            if (!TryGetRoomLocked(playerId, out var room))
                return RoomResultDto.Fail("اتاق پیدا نشد، برگرد خونه و دوباره وارد شو.");
            if (room.Phase != RoomPhases.Writing)
                return RoomResultDto.Fail("الان وقت نوشتن جمله نیست.");
            if (playerId != room.JudgeId)
                return RoomResultDto.Fail("فقط قاضی جمله رو می‌نویسه.");
            var clean = new string((text ?? "")
                .Where(c => !char.IsControl(c) && c is not ('\u202A' or '\u202B' or '\u202C'
                    or '\u202D' or '\u202E' or '\u2066' or '\u2067' or '\u2068' or '\u2069'
                    or '\u200E' or '\u200F' or '\uFEFF'))
                .ToArray()).Trim();
            if (clean.Length == 0)
                return RoomResultDto.Fail("اول جمله‌ت رو بنویس.");
            if (clean.Length > GameData.MaxSentenceLength)
                return RoomResultDto.Fail($"جمله‌ت خیلی طولانیه؛ حداکثر {GameData.MaxSentenceLength} حرف.");
            if (room.SentenceMode == SentenceModes.Ready && !room.Quick
                && !room.SentenceOptions.Any(i => QuickData.Sentences[i] == clean))
                return RoomResultDto.Fail("یکی از سه جمله رو انتخاب کن.");

            room.Sentence = clean;
            room.SentenceOptions.Clear();
            room.Phase = RoomPhases.Submit;
            room.LastActivityUtc = _now();
            return Ok(playerId, room);
        }
    }

    public RoomResultDto SubmitCard(string playerId, int card)
    {
        lock (_gate)
        {
            if (!TryGetRoomLocked(playerId, out var room))
                return RoomResultDto.Fail("اتاق پیدا نشد، برگرد خونه و دوباره وارد شو.");
            if (room.Phase != RoomPhases.Submit)
                return RoomResultDto.Fail("الان وقت فرستادن کارت نیست.");
            if (playerId == room.JudgeId)
                return RoomResultDto.Fail("تو قاضی‌ای، کارت بازی نمی‌کنی.");
            var player = room.Players.FirstOrDefault(p => p.Id == playerId);
            if (player is null || !player.Connected)
                return RoomResultDto.Fail("اتصالت قطع شده، دوباره وارد شو.");
            if (room.Subs.ContainsKey(playerId))
                return RoomResultDto.Fail("کارتت رو قبلاً فرستادی.");
            if (!player.Hand.Remove(card))
                return RoomResultDto.Fail("این کارت توی دستت نیست.");

            room.Subs[playerId] = card;
            MaybeJudgingLocked(room);
            room.LastActivityUtc = _now();
            return Ok(playerId, room);
        }
    }

    // قاضی کارت برنده را با شمارهٔ جایگاه انتخاب می‌کند؛ کارت‌ها ناشناس‌اند و
    // صاحب کارت فقط همین‌جا، در نتیجه، معلوم می‌شود. برنده یک امتیاز می‌گیرد.
    public RoomResultDto PickWinner(string playerId, int slot)
    {
        lock (_gate)
        {
            if (!TryGetRoomLocked(playerId, out var room))
                return RoomResultDto.Fail("اتاق پیدا نشد، برگرد خونه و دوباره وارد شو.");
            if (room.Phase != RoomPhases.Judging)
                return RoomResultDto.Fail("الان وقت انتخاب برنده نیست.");
            if (playerId != room.JudgeId)
                return RoomResultDto.Fail("فقط قاضی برنده رو انتخاب می‌کنه.");
            if (slot < 0 || slot >= room.SubOrder.Count
                || !room.Subs.TryGetValue(room.SubOrder[slot], out var card))
                return RoomResultDto.Fail("این کارت پیدا نشد، دوباره بزن.");
            var ownerId = room.SubOrder[slot];

            room.WinnerOwner = ownerId;
            room.WinnerCard = card;
            var winner = room.Players.FirstOrDefault(p => p.Id == ownerId);
            if (winner is not null) winner.Score++;
            room.Phase = RoomPhases.Result;
            room.ResultSinceUtc = _now();
            room.LastActivityUtc = _now();
            return Ok(playerId, room);
        }
    }

    // دور بعد یا پایان بازی؛ فقط قاضی یا میزبان جلو می‌برد تا بازی گیر نکند.
    public RoomResultDto Advance(string playerId)
    {
        lock (_gate)
        {
            if (!TryGetRoomLocked(playerId, out var room))
                return RoomResultDto.Fail("اتاق پیدا نشد، برگرد خونه و دوباره وارد شو.");
            if (room.Phase != RoomPhases.Result)
                return RoomResultDto.Fail("الان نمی‌شه رفت دور بعد.");
            var player = room.Players.FirstOrDefault(p => p.Id == playerId);
            if (player is null || (playerId != room.JudgeId && !player.Host))
                return RoomResultDto.Fail("فقط قاضی یا میزبان می‌تونه بره دور بعد.");
            // در بازی سریع نتیجه دست‌کم چهار ثانیه می‌ماند، مثل قدم مدیر پس‌زمینه.
            if (room.Quick && room.ResultSinceUtc is { } since
                && _now() - since < TimeSpan.FromSeconds(4))
                return RoomResultDto.Fail("نتیجه رو ببین، بعد می‌ریم دور بعد.");

            if (room.Round >= GameData.Rounds)
            {
                room.Phase = RoomPhases.Ended;
                room.EndMsg = "";
            }
            else
            {
                NextRoundLocked(room);
            }
            room.LastActivityUtc = _now();
            return Ok(playerId, room);
        }
    }

    // «یه دست دیگه»: برگشت به لابی همان اتاق؛ بازیکن‌های قطع‌شده حذف می‌شوند.
    public RoomResultDto PlayAgain(string playerId)
    {
        lock (_gate)
        {
            if (!TryGetRoomLocked(playerId, out var room))
                return RoomResultDto.Fail("اتاق پیدا نشد، برگرد خونه و دوباره وارد شو.");
            var player = room.Players.FirstOrDefault(p => p.Id == playerId);
            if (player is null || !player.Host)
                return RoomResultDto.Fail("فقط میزبان می‌تونه یه دست دیگه شروع کنه.");
            if (room.Phase != RoomPhases.Ended)
                return RoomResultDto.Fail("بازی هنوز تموم نشده.");

            foreach (var gone in room.Players.Where(p => !IsSeatHeldLocked(p)).ToList())
            {
                _roomCodeByPlayerId.Remove(gone.Id);
                room.Players.Remove(gone);
            }
            foreach (var p in room.Players)
            {
                p.Ready = p.Host;
                p.Score = 0;
                p.Hand.Clear();
                p.SeenCards.Clear();
            }
            room.JudgeId = null;
            room.Round = 0;
            room.Sentence = "";
            room.Subs.Clear();
            room.SubOrder = new List<string>();
            room.WinnerOwner = null;
            room.WinnerCard = null;
            room.ResultSinceUtc = null;
            room.EndMsg = "";
            room.SentenceDeck.Clear();
            room.SentenceOptions.Clear();
            room.Phase = RoomPhases.Lobby;
            room.LastActivityUtc = _now();
            return Ok(playerId, room);
        }
    }

    // ترک داوطلبانه یا قطع اتصال. کد اتاق برمی‌گردد تا هاب به بقیه پخش کند؛
    // اگر اتاق از بین رفته باشد دومی false است.
    public (string? RoomCode, bool RoomAlive) RemovePlayer(string playerId)
    {
        lock (_gate)
        {
            return RemovePlayerLocked(playerId);
        }
    }

    // قطع اتصال با ترک داوطلبانه فرق دارد: جای بازیکن تا پایان مهلت بازگشت نگه داشته
    // می‌شود و بازی جلو نمی‌رود؛ نه قاضی عوض می‌شود، نه قضاوت بدون او شروع می‌شود
    // و نه بازی سه‌نفره تمام می‌شود. هاب بعد از مهلت ExpireDisconnect را صدا می‌زند.
    public (string? RoomCode, bool RoomAlive, DateTimeOffset? DisconnectedAtUtc)
        DisconnectPlayer(string playerId)
    {
        lock (_gate)
        {
            if (!_roomCodeByPlayerId.TryGetValue(playerId, out var code)
                || !_roomsByCode.TryGetValue(code, out var room))
                return (null, false, null);
            var player = room.Players.FirstOrDefault(p => p.Id == playerId);
            if (player is null || player.IsBot)
                return (code, true, null);
            if (player.Connected)
            {
                player.Connected = false;
                player.DisconnectedAtUtc = _now();
                room.LastActivityUtc = _now();
            }
            return (code, true, player.DisconnectedAtUtc);
        }
    }

    // پایان مهلت بازگشت: همان رفتار رفتن اعمال می‌شود، ولی فقط اگر بازیکن هنوز
    // با همان اتصال و همان لحظهٔ قطع، قطع مانده باشد؛ برگشتن یا قطع تازه آن را باطل می‌کند.
    public (string? RoomCode, bool RoomAlive) ExpireDisconnect(
        string playerId, DateTimeOffset disconnectedAtUtc)
    {
        lock (_gate)
        {
            if (!_roomCodeByPlayerId.TryGetValue(playerId, out var code)
                || !_roomsByCode.TryGetValue(code, out var room))
                return (null, false);
            var player = room.Players.FirstOrDefault(p => p.Id == playerId);
            if (player is null || player.Connected
                || player.DisconnectedAtUtc != disconnectedAtUtc
                || _now() < disconnectedAtUtc + ReconnectGrace)
                return (code, true);
            player.DisconnectedAtUtc = null;
            return RemovePlayerLocked(playerId);
        }
    }

    public RoomStateDto? StateForPlayer(string playerId)
    {
        lock (_gate)
        {
            return TryGetRoomLocked(playerId, out var room) ? StateOf(room, playerId) : null;
        }
    }

    // نمای هر بازیکن وصل اتاق، برای پخش جداگانه توسط هاب (دست هرکس فقط برای خودش).
    public IReadOnlyList<(string PlayerId, RoomStateDto State)> StatesForRoom(string code)
    {
        lock (_gate)
        {
            if (!_roomsByCode.TryGetValue(code, out var room))
                return Array.Empty<(string, RoomStateDto)>();
            return room.Players
                .Where(p => p.Connected && !p.IsBot)
                .Select(p => (p.Id, StateOf(room, p.Id)))
                .ToList();
        }
    }

    private (string? RoomCode, bool RoomAlive) RemovePlayerLocked(string playerId)
    {
        if (!_roomCodeByPlayerId.TryGetValue(playerId, out var code))
            return (null, false);
        _roomCodeByPlayerId.Remove(playerId);
        if (!_roomsByCode.TryGetValue(code, out var room))
            return (code, false);

        var player = room.Players.FirstOrDefault(p => p.Id == playerId);
        if (player is null)
            return (code, true);

        // بازی سریع با رفتن خود کاربر تمام است؛ بازیکن‌های خودکار اتاق را نگه نمی‌دارند.
        if (room.Quick && !player.IsBot)
        {
            foreach (var p in room.Players)
                _roomCodeByPlayerId.Remove(p.Id);
            _roomsByCode.Remove(code);
            return (code, false);
        }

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
            if (player.Host)
            {
                // میزبانی به یک بازیکن وصل می‌رسد تا «دور بعد» و «یه دست دیگه» گیر نکند.
                player.Host = false;
                var next = room.Players.FirstOrDefault(p => p.Connected)
                    ?? room.Players.FirstOrDefault(p => IsSeatHeldLocked(p));
                if (next is not null) next.Host = true;
            }
            if (room.Phase != RoomPhases.Ended)
            {
                if (room.Players.Count(p => IsSeatHeldLocked(p)) < 2)
                {
                    // قاضی و دست‌کم یک بازیکن لازم است؛ کمتر از آن بازی نمی‌خوابد، تمام می‌شود.
                    room.Phase = RoomPhases.Ended;
                    room.EndMsg = "بازیکن کافی نموند، بازی تموم شد.";
                }
                else if (playerId == room.JudgeId && room.Phase != RoomPhases.Result)
                {
                    // قاضی رفت؛ نوبتش رد می‌شود و نفر بعدیِ ترتیب ورود همان راند قاضی می‌شود.
                    // در نتیجه قاضی عوض نمی‌شود تا نتیجه بماند؛ میزبان جلو می‌برد و
                    // چرخش راند بعد از جای همین قاضی ادامه پیدا می‌کند.
                    room.JudgeId = NextJudgeLocked(room);
                    if (room.Phase == RoomPhases.Writing)
                    {
                        // جمله‌ای نوشته نشده؛ دست‌ها برای قاضی تازه از نو داده می‌شوند.
                        DealHandsLocked(room);
                        DealSentenceOptionsLocked(room);
                    }
                    else
                    {
                        // کارت قاضی تازه از انتخاب‌ها بیرون می‌رود تا کارت خودش را داوری نکند.
                        room.Subs.Remove(room.JudgeId!);
                        room.SubOrder.Remove(room.JudgeId!);
                        MaybeJudgingLocked(room);
                    }
                }
                else
                {
                    // اگر منتظر همین بازیکن بودیم، قضاوت شروع می‌شود.
                    MaybeJudgingLocked(room);
                }
            }
        }

        room.LastActivityUtc = _now();
        if (room.Players.All(p => !p.Connected))
        {
            _roomsByCode.Remove(code);
            return (code, false);
        }
        return (code, true);
    }

    // قاضی بعدی به ترتیب ورود: نفر بعدی که وصل است یا هنوز مهلت بازگشتش تمام نشده؛
    // قطعی کوتاه نوبت کسی را رد نمی‌کند و رفته‌های قطعی رد می‌شوند.
    private string? NextJudgeLocked(Room room)
    {
        var start = room.Players.FindIndex(p => p.Id == room.JudgeId);
        for (var step = 1; step <= room.Players.Count; step++)
        {
            var candidate = room.Players[(start + step) % room.Players.Count];
            if (IsSeatHeldLocked(candidate)) return candidate.Id;
        }
        return room.JudgeId;
    }

    // راند تازه با قاضی نوبتی، دست تازه و نوشتن جملهٔ قاضی شروع می‌شود؛
    // بازیکن‌ها تا ثبت جمله منتظرند. راند اول قاضی تصادفیِ شروع بازی را نگه می‌دارد.
    private void NextRoundLocked(Room room, bool rotateJudge = true)
    {
        if (rotateJudge) room.JudgeId = NextJudgeLocked(room);
        room.Round++;
        DealHandsLocked(room);
        room.Subs.Clear();
        room.SubOrder = new List<string>();
        room.WinnerOwner = null;
        room.WinnerCard = null;
        room.ResultSinceUtc = null;
        room.Sentence = "";
        DealSentenceOptionsLocked(room);
        room.Phase = RoomPhases.Writing;
    }

    private void MaybeJudgingLocked(Room room)
    {
        if (room.Phase != RoomPhases.Submit) return;
        var act = ActivePlayers(room).ToList();
        if (act.Count > 0 && act.All(p => room.Subs.ContainsKey(p.Id)))
        {
            room.Phase = RoomPhases.Judging;
            // ترتیب کارت‌ها به‌هم می‌ریزد تا جای فرستادن معلوم نباشد؛ صاحب‌ها فرستاده نمی‌شوند.
            room.SubOrder = Shuffled(room.Subs.Keys);
        }
    }

    private IEnumerable<Player> ActivePlayers(Room room) =>
        room.Players.Where(p => IsSeatHeldLocked(p) && p.Id != room.JudgeId);

    // جای بازیکن وصل یا قطع‌شده‌ای که هنوز در مهلت بازگشت است نگه داشته می‌شود.
    private bool IsSeatHeldLocked(Player player) =>
        player.Connected
        || (player.DisconnectedAtUtc is { } at && _now() < at + ReconnectGrace);

    // هر راند برای هر بازیکن غیرقاضی ۱۰ کارت تازه و رندوم داده می‌شود.
    // داخل یک دست و بین دست‌های همان راند کارت تکراری نیست؛ کارت‌های قبلی همان
    // بازیکن در همین بازی هم تا وقتی کارت ندیده هست دوباره داده نمی‌شوند.
    private void DealHandsLocked(Room room)
    {
        var pool = Shuffled(Enumerable.Range(0, GameData.CardCount));
        foreach (var player in room.Players)
        {
            player.Hand.Clear();
            if (player.Id == room.JudgeId) continue;

            var fresh = pool.Where(card => !player.SeenCards.Contains(card))
                .Take(GameData.HandSize).ToList();
            if (fresh.Count < GameData.HandSize)
            {
                // فقط وقتی کارت ندیده برای این بازیکن نمانده، از کارت‌های قبلی خودش پر می‌شود.
                fresh.AddRange(pool.Where(card => !fresh.Contains(card))
                    .Take(GameData.HandSize - fresh.Count));
            }
            foreach (var card in fresh) pool.Remove(card);
            player.Hand.AddRange(Shuffled(fresh));
            player.SeenCards.UnionWith(fresh);
        }
        room.Deck = pool;
    }

    private List<T> Shuffled<T>(IEnumerable<T> items)
    {
        var list = items.ToList();
        for (var i = list.Count - 1; i > 0; i--)
        {
            var j = _nextInt(i + 1);
            (list[i], list[j]) = (list[j], list[i]);
        }
        return list;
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
                if (_roomCodeByPlayerId.TryGetValue(player.Id, out var mapped) && mapped == code)
                    _roomCodeByPlayerId.Remove(player.Id);
            _roomsByCode.Remove(code);
        }
    }

    private static Player NewPlayer(string playerId, PlayerIdentity identity,
        bool ready = false, bool host = false) => new()
    {
        Id = playerId,
        UserId = identity.UserId,
        Name = identity.Name,
        Username = identity.Username,
        AvatarUrl = identity.AvatarUrl,
        Ready = ready,
        Host = host,
    };

    private RoomResultDto Ok(string playerId, Room room) =>
        new(true, null, playerId, StateOf(room, playerId));


    // کد اتاق‌هایی که این حساب الان در آن‌هاست؛ هاب قبل از ورود تازه به آن‌ها پخش می‌کند.
    public IReadOnlyList<string> CodesOfUser(string userId)
    {
        lock (_gate)
        {
            return _roomsByCode.Values
                .Where(r => r.Players.Any(p => p.UserId == userId && !p.IsBot))
                .Select(r => r.Code).ToList();
        }
    }

    private void LeaveOtherRoomsLocked(string playerId, string userId, string? exceptCode = null)
    {
        var others = _roomsByCode.Values
            .Where(r => r.Code != exceptCode)
            .SelectMany(r => r.Players)
            .Where(p => p.Id == playerId || (p.UserId == userId && !p.IsBot))
            .Select(p => p.Id).Distinct().ToList();
        foreach (var id in others) RemovePlayerLocked(id);
    }

    private static string SnapshotLocked(Room room) =>
        string.Join("|", room.Phase, room.Round, room.Players.Count,
            room.Players.Count(p => p.Ready), room.Subs.Count,
            room.Sentence, room.WinnerOwner ?? "");

    private static string NewConnectionLikeId()
    {
        const string alphabet =
            "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
        var bytes = RandomNumberGenerator.GetBytes(22);
        return new string(bytes.Select(b => alphabet[b % alphabet.Length]).ToArray());
    }

    private static RoomStateDto StateOf(Room room, string forPlayerId)
    {
        // هر نما شمارهٔ تازه می‌گیرد؛ ترتیب ساخت زیر قفل اتاق قطعی است و
        // اگر پاسخ عملیات و پخش وضعیت نامرتب برسند، فرانت قدیمی‌تر را رد می‌کند.
        var seq = ++room.StateSeq;
        var me = room.Players.FirstOrDefault(p => p.Id == forPlayerId);
        // قاضی صاحب کارت‌ها را نمی‌گیرد تا ناشناس انتخاب کند؛ بازیکن‌ها صاحب را می‌بینند.
        var judging = room.Phase is RoomPhases.Judging or RoomPhases.Result or RoomPhases.Ended
            ? room.SubOrder.Select((owner, slot) => new JudgingCardDto(slot, room.Subs[owner],
                forPlayerId == room.JudgeId ? null : owner)).ToList()
            : new List<JudgingCardDto>();
        return new RoomStateDto(
            room.Code,
            room.Phase,
            room.Players
                .Select(p => new PlayerDto(p.Id, p.Name, p.Username, p.AvatarUrl,
                    p.Ready, p.Host, p.Connected, p.Score))
                .ToList(),
            room.JudgeId,
            room.Round,
            room.Sentence,
            me is null ? Array.Empty<int>() : me.Hand.ToList(),
            room.Subs.Keys.ToList(),
            judging,
            room.WinnerOwner is not null && room.WinnerCard is not null
                ? new WinnerDto(room.WinnerOwner, room.WinnerCard.Value)
                : null,
            room.EndMsg,
            room.Quick,
            seq,
            room.SentenceMode,
            room.Phase == RoomPhases.Writing && forPlayerId == room.JudgeId
                ? room.SentenceOptions.Select(i => QuickData.Sentences[i]).ToList()
                : Array.Empty<string>());
    }
}
