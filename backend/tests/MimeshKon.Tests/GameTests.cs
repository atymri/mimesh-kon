using MimeshKon.Api.Rooms;
using Xunit;

namespace MimeshKon.Tests;

// فاز ۲: بازی کامل روی سرور، از شروع تا رتبه‌بندی و «یه دست دیگه».
public class GameTests
{
    // تصادفی قطعی: همیشه صفر، پس قاضی نفر اول (میزبان) می‌شود.
    private static RoomService Service() => new(() => "1234", null, _ => 0);

    private static RoomService StartedRoom()
    {
        var rooms = Service();
        rooms.CreateRoom("host", "میزبان");
        rooms.JoinRoom("g1", "1234", "سارا");
        rooms.JoinRoom("g2", "1234", "رضا");
        rooms.ToggleReady("g1");
        rooms.ToggleReady("g2");
        var started = rooms.StartGame("host");
        Assert.True(started.Ok, started.Error);
        return rooms;
    }

    [Fact]
    public void StartGame_PicksFixedJudgeDealsFourCardsAndSentence()
    {
        var rooms = StartedRoom();
        var host = rooms.StateForPlayer("host")!;
        Assert.Equal(RoomPhases.Submit, host.Phase);
        Assert.Equal(1, host.Round);
        Assert.Equal("host", host.JudgeId);
        Assert.NotEqual("", host.Sentence);
        Assert.Empty(host.MyHand); // قاضی کارت بازی نمی‌کند

        var g1 = rooms.StateForPlayer("g1")!;
        var g2 = rooms.StateForPlayer("g2")!;
        Assert.Equal(GameData.HandSize, g1.MyHand.Count);
        Assert.Equal(GameData.HandSize, g2.MyHand.Count);
        // کارت تکراری بین دست‌ها نیست.
        Assert.Empty(g1.MyHand.Intersect(g2.MyHand));
    }

    [Fact]
    public void SubmitCard_HidesCardUntilJudgingAndJudgeCannotPlay()
    {
        var rooms = StartedRoom();
        var judgeSubmit = rooms.SubmitCard("host", 0);
        Assert.False(judgeSubmit.Ok);
        Assert.Contains("قاضی", judgeSubmit.Error);

        var card = rooms.StateForPlayer("g1")!.MyHand[0];
        Assert.True(rooms.SubmitCard("g1", card).Ok);

        // بقیه فقط می‌بینند سارا فرستاده، نه کدام کارت را.
        var seenByG2 = rooms.StateForPlayer("g2")!;
        Assert.Equal(-1, seenByG2.Subs["g1"]);
        Assert.Equal(3, rooms.StateForPlayer("g1")!.MyHand.Count);

        var again = rooms.SubmitCard("g1", rooms.StateForPlayer("g1")!.MyHand[0]);
        Assert.False(again.Ok);

        var g2Card = rooms.StateForPlayer("g2")!.MyHand[0];
        var judging = rooms.SubmitCard("g2", g2Card);
        Assert.True(judging.Ok);
        Assert.Equal(RoomPhases.Judging, judging.State!.Phase);
        Assert.Equal(card, judging.State.Subs["g1"]);
        Assert.Equal(2, judging.State.SubOrder.Count);
    }

    [Fact]
    public void PickWinner_OnlyJudgeScoresAndAdvanceRefillsHands()
    {
        var rooms = StartedRoom();
        rooms.SubmitCard("g1", rooms.StateForPlayer("g1")!.MyHand[0]);
        rooms.SubmitCard("g2", rooms.StateForPlayer("g2")!.MyHand[0]);

        var notJudge = rooms.PickWinner("g1", "g1");
        Assert.False(notJudge.Ok);
        Assert.Contains("قاضی", notJudge.Error);

        var result = rooms.PickWinner("host", "g1");
        Assert.True(result.Ok);
        Assert.Equal(RoomPhases.Result, result.State!.Phase);
        Assert.Equal("g1", result.State.Winner!.Owner);
        Assert.Equal(1, result.State.Players.Single(p => p.Id == "g1").Score);

        var next = rooms.Advance("host");
        Assert.True(next.Ok);
        Assert.Equal(2, next.State!.Round);
        Assert.Equal(RoomPhases.Submit, next.State.Phase);
        Assert.Equal(GameData.HandSize, rooms.StateForPlayer("g1")!.MyHand.Count);
        Assert.Equal(GameData.HandSize, rooms.StateForPlayer("g2")!.MyHand.Count);
    }

    [Fact]
    public void FullGame_SixRoundsSameJudgeThenEndedAndPlayAgain()
    {
        var rooms = StartedRoom();
        for (var round = 1; round <= GameData.Rounds; round++)
        {
            var state = rooms.StateForPlayer("host")!;
            Assert.Equal(round, state.Round);
            Assert.Equal("host", state.JudgeId); // قاضی تا آخر بازی ثابت است
            rooms.SubmitCard("g1", rooms.StateForPlayer("g1")!.MyHand[0]);
            rooms.SubmitCard("g2", rooms.StateForPlayer("g2")!.MyHand[0]);
            Assert.True(rooms.PickWinner("host", round % 2 == 0 ? "g2" : "g1").Ok);
            Assert.True(rooms.Advance("host").Ok);
        }

        var ended = rooms.StateForPlayer("host")!;
        Assert.Equal(RoomPhases.Ended, ended.Phase);
        Assert.Equal(3, ended.Players.Single(p => p.Id == "g1").Score);
        Assert.Equal(3, ended.Players.Single(p => p.Id == "g2").Score);
        Assert.Equal(0, ended.Players.Single(p => p.Id == "host").Score);

        var again = rooms.PlayAgain("host");
        Assert.True(again.Ok);
        Assert.Equal(RoomPhases.Lobby, again.State!.Phase);
        Assert.Null(again.State.JudgeId);
        Assert.All(again.State.Players, p => Assert.Equal(0, p.Score));
        Assert.True(again.State.Players.Single(p => p.Host).Ready);
        Assert.False(again.State.Players.Single(p => p.Id == "g1").Ready);
    }

    [Fact]
    public void Disconnect_MidSubmitLetsJudgingStartWithoutThem()
    {
        var rooms = StartedRoom();
        rooms.SubmitCard("g1", rooms.StateForPlayer("g1")!.MyHand[0]);
        rooms.RemovePlayer("g2"); // منتظر رضا بودیم؛ رفت

        var state = rooms.StateForPlayer("host")!;
        Assert.Equal(RoomPhases.Judging, state.Phase);
        Assert.False(state.Players.Single(p => p.Id == "g2").Connected);
        Assert.True(rooms.PickWinner("host", "g1").Ok);
    }

    [Fact]
    public void Disconnect_JudgeEndsGameWithMessage()
    {
        var rooms = StartedRoom();
        rooms.RemovePlayer("host");

        var state = rooms.StateForPlayer("g1")!;
        Assert.Equal(RoomPhases.Ended, state.Phase);
        Assert.Contains("قاضی", state.EndMsg);
        // میزبانی به یک بازیکن وصل رسیده تا «یه دست دیگه» گیر نکند.
        Assert.Contains(state.Players, p => p.Host && p.Connected);
    }

    [Fact]
    public void StartGame_NotReadyNamesWhoAndTooFewExplains()
    {
        var rooms = Service();
        rooms.CreateRoom("host", "میزبان");
        var tooFew = rooms.StartGame("host");
        Assert.False(tooFew.Ok);
        Assert.Contains("حداقل 3 نفر", tooFew.Error);

        rooms.JoinRoom("g1", "1234", "سارا");
        rooms.JoinRoom("g2", "1234", "رضا");
        rooms.ToggleReady("g1");
        var notReady = rooms.StartGame("host");
        Assert.False(notReady.Ok);
        Assert.Contains("رضا", notReady.Error);
        Assert.DoesNotContain("سارا", notReady.Error);
    }
}
