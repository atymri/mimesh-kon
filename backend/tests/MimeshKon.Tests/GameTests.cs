using MimeshKon.Api.Rooms;
using Xunit;

namespace MimeshKon.Tests;

// فاز ۲: بازی کامل روی سرور، از شروع تا رتبه‌بندی و «یه دست دیگه».
public class GameTests
{
    private static PlayerIdentity Id(string id, string name) => new(id + "-user", name, id, null);
    // تصادفی قطعی: همیشه صفر، پس قاضی نفر اول (میزبان) می‌شود.
    private static RoomService Service() => new(() => "1234", null, _ => 0);

    private static RoomService StartedRoom()
    {
        var rooms = Service();
        rooms.CreateRoom("host", Id("host", "میزبان"));
        rooms.JoinRoom("g1", "1234", Id("g1", "سارا"));
        rooms.JoinRoom("g2", "1234", Id("g2", "رضا"));
        rooms.ToggleReady("g1");
        rooms.ToggleReady("g2");
        var started = rooms.StartGame("host");
        Assert.True(started.Ok, started.Error);
        return rooms;
    }

    // اتاق شروع‌شده‌ای که قاضی جملهٔ راند را هم ثبت کرده است.
    private static RoomService PlayingRoom()
    {
        var rooms = StartedRoom();
        var written = rooms.SubmitSentence("host", "وقتی ساعت سه صبحه…");
        Assert.True(written.Ok, written.Error);
        return rooms;
    }

    [Fact]
    public void StartGame_PicksRandomFirstJudgeDealsTenCardsAndWaitsForSentence()
    {
        var rooms = StartedRoom();
        var host = rooms.StateForPlayer("host")!;
        Assert.Equal(RoomPhases.Writing, host.Phase);
        Assert.Equal(1, host.Round);
        Assert.Equal("host", host.JudgeId);
        Assert.Equal("", host.Sentence); // جمله را قاضی خودش می‌نویسد
        Assert.Equal(10, GameData.HandSize);
        Assert.True(GameData.CardCount >= 220); // مجموعهٔ دستچین‌شدهٔ بین‌المللی و ایرانی
        Assert.Empty(host.MyHand); // قاضی کارت بازی نمی‌کند

        var g1 = rooms.StateForPlayer("g1")!;
        var g2 = rooms.StateForPlayer("g2")!;
        Assert.Equal(GameData.HandSize, g1.MyHand.Count);
        Assert.Equal(GameData.HandSize, g2.MyHand.Count);
        // کارت تکراری بین دست‌ها نیست.
        Assert.Empty(g1.MyHand.Intersect(g2.MyHand));
    }

    [Fact]
    public void SubmitSentence_OnlyJudgeAndPlayersWaitUntilThen()
    {
        var rooms = StartedRoom();
        // تا جمله ثبت نشده کارت فرستاده نمی‌شود.
        var early = rooms.SubmitCard("g1", rooms.StateForPlayer("g1")!.MyHand[0]);
        Assert.False(early.Ok);

        var notJudge = rooms.SubmitSentence("g1", "جملهٔ من");
        Assert.False(notJudge.Ok);
        Assert.Contains("قاضی", notJudge.Error);
        Assert.False(rooms.SubmitSentence("host", "   ").Ok);
        Assert.False(rooms.SubmitSentence("host", new string('x', GameData.MaxSentenceLength + 1)).Ok);

        var written = rooms.SubmitSentence("host", "  وقتی ساعت سه صبحه…  ");
        Assert.True(written.Ok, written.Error);
        Assert.Equal(RoomPhases.Submit, written.State!.Phase);
        Assert.Equal("وقتی ساعت سه صبحه…", written.State.Sentence);
        // دوباره نوشتن در همان راند نمی‌شود.
        Assert.False(rooms.SubmitSentence("host", "یه جملهٔ دیگه").Ok);
    }

    [Fact]
    public void SubmitCard_HidesCardUntilJudgingAndJudgeCannotPlay()
    {
        var rooms = PlayingRoom();
        var judgeSubmit = rooms.SubmitCard("host", 0);
        Assert.False(judgeSubmit.Ok);
        Assert.Contains("قاضی", judgeSubmit.Error);

        var card = rooms.StateForPlayer("g1")!.MyHand[0];
        Assert.True(rooms.SubmitCard("g1", card).Ok);

        // بقیه فقط می‌بینند سارا فرستاده، نه کدام کارت را.
        var seenByG2 = rooms.StateForPlayer("g2")!;
        Assert.Contains("g1", seenByG2.Submitted);
        Assert.Empty(seenByG2.JudgingCards);
        Assert.Equal(9, rooms.StateForPlayer("g1")!.MyHand.Count);

        var again = rooms.SubmitCard("g1", rooms.StateForPlayer("g1")!.MyHand[0]);
        Assert.False(again.Ok);

        var g2Card = rooms.StateForPlayer("g2")!.MyHand[0];
        var judging = rooms.SubmitCard("g2", g2Card);
        Assert.True(judging.Ok);
        Assert.Equal(RoomPhases.Judging, judging.State!.Phase);
        // بازیکن‌ها صاحب هر کارت را می‌بینند؛ قاضی اصلاً صاحب را نمی‌گیرد و ناشناس انتخاب می‌کند.
        Assert.Equal(2, judging.State.JudgingCards.Count);
        Assert.Contains(judging.State.JudgingCards, c => c.Card == card && c.Owner == "g1");
        Assert.Contains(judging.State.JudgingCards, c => c.Card == g2Card && c.Owner == "g2");
        var seenByJudge = rooms.StateForPlayer("host")!;
        Assert.Equal(2, seenByJudge.JudgingCards.Count);
        Assert.All(seenByJudge.JudgingCards, c => Assert.Null(c.Owner));
    }

    [Fact]
    public void PickWinner_OnlyJudgeScoresAndAdvanceDealsFreshTenCards()
    {
        var rooms = PlayingRoom();
        var firstHands = new Dictionary<string, HashSet<int>>
        {
            ["g1"] = rooms.StateForPlayer("g1")!.MyHand.ToHashSet(),
            ["g2"] = rooms.StateForPlayer("g2")!.MyHand.ToHashSet(),
        };
        rooms.SubmitCard("g1", rooms.StateForPlayer("g1")!.MyHand[0]);
        rooms.SubmitCard("g2", rooms.StateForPlayer("g2")!.MyHand[0]);

        var notJudge = rooms.PickWinner("g1", 0);
        Assert.False(notJudge.Ok);
        Assert.Contains("قاضی", notJudge.Error);

        var result = rooms.PickWinner("host", 1); // جایگاه ۱ کارت ساراست، ولی در قضاوت معلوم نیست
        Assert.True(result.Ok);
        Assert.Equal(RoomPhases.Result, result.State!.Phase);
        Assert.Equal("g1", result.State.Winner!.Owner);
        Assert.Equal(1, result.State.Players.Single(p => p.Id == "g1").Score);

        var next = rooms.Advance("host");
        Assert.True(next.Ok);
        Assert.Equal(2, next.State!.Round);
        // قاضی نوبتی است: راند دوم نوبت ساراست و او کارت ندارد.
        Assert.Equal("g1", next.State.JudgeId);
        Assert.Empty(rooms.StateForPlayer("g1")!.MyHand);
        // راند بعد با نوشتن جملهٔ قاضی شروع می‌شود و هر بازیکن ۱۰ کارت تازه دارد.
        Assert.Equal(RoomPhases.Writing, next.State.Phase);
        Assert.Equal("", next.State.Sentence);
        foreach (var id in new[] { "host", "g2" })
        {
            var hand = rooms.StateForPlayer(id)!.MyHand;
            Assert.Equal(GameData.HandSize, hand.Count);
            Assert.Equal(hand.Count, hand.Distinct().Count());
            if (firstHands.TryGetValue(id, out var before))
                Assert.Empty(hand.Intersect(before));
        }
        Assert.Empty(rooms.StateForPlayer("host")!.MyHand
            .Intersect(rooms.StateForPlayer("g2")!.MyHand));
    }

    [Fact]
    public void FullGame_JudgeRotatesByJoinOrderThenEndedAndPlayAgain()
    {
        var rooms = StartedRoom();
        var order = new[] { "host", "g1", "g2" }; // ترتیب ورود؛ قاضی اول تصادفی (اینجا میزبان)
        var seen = order.ToDictionary(id => id, _ => new HashSet<int>());
        for (var round = 1; round <= GameData.Rounds; round++)
        {
            var judge = order[(round - 1) % order.Length];
            var state = rooms.StateForPlayer("host")!;
            Assert.Equal(round, state.Round);
            Assert.Equal(judge, state.JudgeId);
            Assert.Equal(RoomPhases.Writing, state.Phase);
            Assert.Empty(rooms.StateForPlayer(judge)!.MyHand); // قاضی این راند کارت ندارد
            // هر راند دست تازهٔ ۱۰ کارته است و کارت قبلی همان بازیکن برنمی‌گردد.
            foreach (var id in order.Where(id => id != judge))
            {
                var hand = rooms.StateForPlayer(id)!.MyHand;
                Assert.Equal(GameData.HandSize, hand.Count);
                Assert.Equal(hand.Count, hand.Distinct().Count());
                Assert.Empty(hand.Intersect(seen[id]));
                seen[id].UnionWith(hand);
            }
            Assert.True(rooms.SubmitSentence(judge, $"جملهٔ راند {round}").Ok);
            foreach (var id in order.Where(id => id != judge))
                Assert.True(rooms.SubmitCard(id, rooms.StateForPlayer(id)!.MyHand[0]).Ok);
            Assert.True(rooms.PickWinner(judge, round % 2 == 0 ? 0 : 1).Ok);
            Assert.True(rooms.Advance("host").Ok);
        }

        var ended = rooms.StateForPlayer("host")!;
        Assert.Equal(RoomPhases.Ended, ended.Phase);
        Assert.Equal(GameData.Rounds, ended.Players.Sum(p => p.Score));
        Assert.Equal(3, ended.Players.Count); // رتبه‌بندی نهایی همه را دارد

        var again = rooms.PlayAgain("host");
        Assert.True(again.Ok);
        Assert.Equal(RoomPhases.Lobby, again.State!.Phase);
        Assert.Null(again.State.JudgeId);
        Assert.All(again.State.Players, p => Assert.Equal(0, p.Score));
        Assert.True(again.State.Players.Single(p => p.Host).Ready);
        Assert.False(again.State.Players.Single(p => p.Id == "g1").Ready);
    }

    [Fact]
    public void FullRoom_EveryRoundFreshTenWithoutOwnRepeats()
    {
        var rooms = Service();
        rooms.CreateRoom("host", Id("host", "میزبان"));
        var order = new[] { "host", "g1", "g2", "g3", "g4", "g5" };
        foreach (var id in order.Skip(1))
        {
            rooms.JoinRoom(id, "1234", Id(id, id));
            rooms.ToggleReady(id);
        }
        Assert.True(rooms.StartGame("host").Ok);
        var seen = order.ToDictionary(id => id, _ => new HashSet<int>());
        var judges = new List<string>();
        for (var round = 1; round <= GameData.Rounds; round++)
        {
            var judge = rooms.StateForPlayer("host")!.JudgeId!;
            judges.Add(judge);
            var players = order.Where(id => id != judge).ToArray();
            var hands = players.Select(id => rooms.StateForPlayer(id)!.MyHand).ToList();
            Assert.All(hands, hand => Assert.Equal(GameData.HandSize, hand.Count));
            Assert.Equal(players.Length * GameData.HandSize, hands.SelectMany(h => h).Distinct().Count());
            for (var i = 0; i < players.Length; i++)
            {
                Assert.Empty(hands[i].Intersect(seen[players[i]]));
                seen[players[i]].UnionWith(hands[i]);
            }
            Assert.True(rooms.SubmitSentence(judge, $"جملهٔ راند {round}").Ok);
            foreach (var id in players)
                Assert.True(rooms.SubmitCard(id, rooms.StateForPlayer(id)!.MyHand[0]).Ok);
            Assert.True(rooms.PickWinner(judge, 0).Ok);
            Assert.True(rooms.Advance("host").Ok);
        }
        // با ۶ نفر و ۶ راند هر نفر دقیقاً یک‌بار قاضی می‌شود.
        Assert.Equal(order, judges);
        Assert.Equal(RoomPhases.Ended, rooms.StateForPlayer("host")!.Phase);
    }

    [Fact]
    public void Disconnect_MidSubmitLetsJudgingStartWithoutThem()
    {
        var rooms = PlayingRoom();
        rooms.SubmitCard("g1", rooms.StateForPlayer("g1")!.MyHand[0]);
        rooms.RemovePlayer("g2"); // منتظر رضا بودیم؛ رفت

        var state = rooms.StateForPlayer("host")!;
        Assert.Equal(RoomPhases.Judging, state.Phase);
        Assert.False(state.Players.Single(p => p.Id == "g2").Connected);
        Assert.True(rooms.PickWinner("host", 0).Ok);
    }

    [Fact]
    public void Disconnect_JudgeLeavesNextPlayerJudgesSameRound()
    {
        var rooms = StartedRoom(); // راند اول قاضی میزبان است، در حال نوشتن جمله
        rooms.RemovePlayer("host");

        var state = rooms.StateForPlayer("g1")!;
        Assert.Equal(RoomPhases.Writing, state.Phase); // بازی نخوابیده
        Assert.Equal("g1", state.JudgeId); // نفر بعدی ترتیب ورود قاضی شد
        Assert.Empty(state.MyHand);
        Assert.Equal(GameData.HandSize, rooms.StateForPlayer("g2")!.MyHand.Count);
        // میزبانی به یک بازیکن وصل رسیده تا «دور بعد» و «یه دست دیگه» گیر نکند.
        Assert.Contains(state.Players, p => p.Host && p.Connected);

        Assert.True(rooms.SubmitSentence("g1", "جملهٔ قاضی تازه").Ok);
        Assert.True(rooms.SubmitCard("g2", rooms.StateForPlayer("g2")!.MyHand[0]).Ok);
        Assert.True(rooms.PickWinner("g1", 0).Ok);
        var next = rooms.Advance("g1");
        Assert.True(next.Ok);
        // نوبت میزبانِ رفته رد می‌شود؛ راند دوم قاضی رضاست.
        Assert.Equal("g2", next.State!.JudgeId);
    }

    [Fact]
    public void Disconnect_JudgeLeavesDuringJudgingNewJudgePicks()
    {
        var rooms = PlayingRoom();
        rooms.SubmitCard("g1", rooms.StateForPlayer("g1")!.MyHand[0]);
        rooms.SubmitCard("g2", rooms.StateForPlayer("g2")!.MyHand[0]);
        Assert.Equal(RoomPhases.Judging, rooms.StateForPlayer("host")!.Phase);

        rooms.RemovePlayer("host");
        var state = rooms.StateForPlayer("g1")!;
        Assert.Equal(RoomPhases.Judging, state.Phase);
        Assert.Equal("g1", state.JudgeId);
        // کارت خود قاضی تازه از انتخاب‌ها بیرون رفته؛ فقط کارت رضا مانده.
        Assert.Single(state.JudgingCards);
        var result = rooms.PickWinner("g1", 0);
        Assert.True(result.Ok, result.Error);
        Assert.Equal("g2", result.State!.Winner!.Owner);
    }

    [Fact]
    public void Disconnect_LeftPlayerTurnIsSkippedInRotation()
    {
        var rooms = StartedRoom();
        rooms.RemovePlayer("g2"); // رضا قبل از نوبتش رفت
        Assert.True(rooms.SubmitSentence("host", "جمله").Ok);
        Assert.True(rooms.SubmitCard("g1", rooms.StateForPlayer("g1")!.MyHand[0]).Ok);
        Assert.True(rooms.PickWinner("host", 0).Ok);
        Assert.Equal("g1", rooms.Advance("host").State!.JudgeId);
        Assert.True(rooms.SubmitSentence("g1", "جملهٔ دوم").Ok);
        Assert.True(rooms.SubmitCard("host", rooms.StateForPlayer("host")!.MyHand[0]).Ok);
        Assert.True(rooms.PickWinner("g1", 0).Ok);
        // نوبت رضای رفته رد می‌شود و دوباره میزبان قاضی است.
        Assert.Equal("host", rooms.Advance("host").State!.JudgeId);
    }

    [Fact]
    public void StartGame_NotReadyNamesWhoAndTooFewExplains()
    {
        var rooms = Service();
        rooms.CreateRoom("host", Id("host", "میزبان"));
        var tooFew = rooms.StartGame("host");
        Assert.False(tooFew.Ok);
        Assert.Contains("حداقل 3 نفر", tooFew.Error);

        rooms.JoinRoom("g1", "1234", Id("g1", "سارا"));
        rooms.JoinRoom("g2", "1234", Id("g2", "رضا"));
        rooms.ToggleReady("g1");
        var notReady = rooms.StartGame("host");
        Assert.False(notReady.Ok);
        Assert.Contains("رضا", notReady.Error);
        Assert.DoesNotContain("سارا", notReady.Error);
    }
}

public class SentenceModeTests
{
    private static PlayerIdentity Id(string id, string name) => new(id + "-user", name, id, null);

    [Fact]
    public void ReadyMode_JudgeGetsThreeOptionsRefreshAndOnlyThoseSubmit()
    {
        var rooms = new RoomService(() => "1234", null, _ => 0);
        var created = rooms.CreateRoom("host", Id("host", "میزبان"), SentenceModes.Ready);
        Assert.Equal(SentenceModes.Ready, created.State!.SentenceMode);
        rooms.JoinRoom("g1", "1234", Id("g1", "سارا"));
        rooms.JoinRoom("g2", "1234", Id("g2", "رضا"));
        rooms.ToggleReady("g1");
        rooms.ToggleReady("g2");
        Assert.True(rooms.StartGame("host").Ok);

        var judge = rooms.StateForPlayer("host")!;
        Assert.Equal(3, judge.SentenceOptions!.Count);
        Assert.Equal(3, judge.SentenceOptions.Distinct().Count());
        Assert.Empty(rooms.StateForPlayer("g1")!.SentenceOptions!);
        Assert.False(rooms.SubmitSentence("host", "جملهٔ دلخواه").Ok);
        Assert.False(rooms.RefreshSentenceOptions("g1").Ok);

        var refreshed = rooms.RefreshSentenceOptions("host");
        Assert.True(refreshed.Ok, refreshed.Error);
        Assert.Equal(3, refreshed.State!.SentenceOptions!.Count);
        Assert.Empty(refreshed.State.SentenceOptions.Intersect(judge.SentenceOptions));
        var chosen = refreshed.State.SentenceOptions[0];
        var submitted = rooms.SubmitSentence("host", chosen);
        Assert.True(submitted.Ok, submitted.Error);
        Assert.Equal(chosen, submitted.State!.Sentence);
        Assert.Equal(RoomPhases.Submit, submitted.State.Phase);
    }

    [Fact]
    public void PlayersMode_IsDefaultAndJudgeWrites()
    {
        var rooms = new RoomService(() => "1234", null, _ => 0);
        var created = rooms.CreateRoom("host", Id("host", "میزبان"));
        Assert.Equal(SentenceModes.Players, created.State!.SentenceMode);
    }
}
