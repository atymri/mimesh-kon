using MimeshKon.Api.Rooms;
using Xunit;

namespace MimeshKon.Tests;

// مهلت بازگشت قطع اتصال: قطعی کوتاه جای بازیکن را نگه می‌دارد و بازی را جلو نمی‌برد؛
// فقط بعد از پایان مهلت رفتار رفتن اعمال می‌شود.
public class DisconnectGraceTests
{
    private static PlayerIdentity Id(string id, string name) => new(id + "-user", name, id, null);

    private sealed class Clock
    {
        public DateTimeOffset Now = DateTimeOffset.UtcNow;
        public void Advance(double seconds) => Now += TimeSpan.FromSeconds(seconds);
    }

    private static RoomService StartedRoom(Clock clock)
    {
        var rooms = new RoomService(() => "1234", () => clock.Now, _ => 0);
        rooms.CreateRoom("host", Id("host", "میزبان"));
        rooms.JoinRoom("g1", "1234", Id("g1", "سارا"));
        rooms.JoinRoom("g2", "1234", Id("g2", "رضا"));
        rooms.ToggleReady("g1");
        rooms.ToggleReady("g2");
        Assert.True(rooms.StartGame("host").Ok);
        return rooms;
    }

    [Fact]
    public void JudgeDisconnect_ShortDropKeepsTurnAndReconnectResumes()
    {
        var clock = new Clock();
        var rooms = StartedRoom(clock); // قاضی راند اول میزبان است

        var (_, alive, at) = rooms.DisconnectPlayer("host");
        Assert.True(alive);
        Assert.NotNull(at);
        clock.Advance(10);

        // در مهلت، قاضی عوض نشده و بازی سه‌نفره تمام نشده است.
        var waiting = rooms.StateForPlayer("g1")!;
        Assert.Equal(RoomPhases.Writing, waiting.Phase);
        Assert.Equal("host", waiting.JudgeId);
        Assert.False(waiting.Players.Single(p => p.Id == "host").Connected);

        var back = rooms.JoinRoom("host-new", "1234", Id("host", "میزبان"));
        Assert.True(back.Ok, back.Error);
        Assert.Equal("host-new", back.State!.JudgeId);
        Assert.True(back.State.Players.Single(p => p.Id == "host-new").Connected);
        Assert.True(rooms.SubmitSentence("host-new", "جملهٔ قاضی برگشته").Ok);

        // پایان مهلتِ اتصال قدیمی روی اتصال تازه اثر نمی‌گذارد.
        clock.Advance(60);
        rooms.ExpireDisconnect("host", at!.Value);
        Assert.Equal(RoomPhases.Submit, rooms.StateForPlayer("host-new")!.Phase);
    }

    [Fact]
    public void PlayerDisconnect_MidSubmitJudgingWaitsForGrace()
    {
        var clock = new Clock();
        var rooms = StartedRoom(clock);
        Assert.True(rooms.SubmitSentence("host", "جمله").Ok);
        rooms.SubmitCard("g1", rooms.StateForPlayer("g1")!.MyHand[0]);

        var (_, _, at) = rooms.DisconnectPlayer("g2");
        clock.Advance(5);
        // قضاوت بدون رضا شروع نمی‌شود؛ هنوز در مهلت بازگشت است.
        Assert.Equal(RoomPhases.Submit, rooms.StateForPlayer("host")!.Phase);

        var back = rooms.JoinRoom("g2-new", "1234", Id("g2", "رضا"));
        Assert.True(back.Ok, back.Error);
        Assert.Equal(GameData.HandSize, back.State!.MyHand.Count);
        var sent = rooms.SubmitCard("g2-new", back.State.MyHand[0]);
        Assert.True(sent.Ok, sent.Error);
        Assert.Equal(RoomPhases.Judging, sent.State!.Phase);
        Assert.NotNull(at);
    }

    [Fact]
    public void GraceExpiry_AppliesLeavingBehaviour()
    {
        var clock = new Clock();
        var rooms = StartedRoom(clock);
        Assert.True(rooms.SubmitSentence("host", "جمله").Ok);
        rooms.SubmitCard("g1", rooms.StateForPlayer("g1")!.MyHand[0]);
        var (_, _, at) = rooms.DisconnectPlayer("g2");

        // قبل از پایان مهلت، انقضا کاری نمی‌کند.
        clock.Advance(10);
        rooms.ExpireDisconnect("g2", at!.Value);
        Assert.Equal(RoomPhases.Submit, rooms.StateForPlayer("host")!.Phase);

        clock.Advance(25);
        var (_, alive) = rooms.ExpireDisconnect("g2", at.Value);
        Assert.True(alive);
        // حالا رفتن اعمال شده و قضاوت بدون رضا شروع می‌شود.
        Assert.Equal(RoomPhases.Judging, rooms.StateForPlayer("host")!.Phase);
        Assert.True(rooms.PickWinner("host", 0).Ok);
    }

    [Fact]
    public void JudgeGraceExpiry_NextPlayerJudgesAndGameContinues()
    {
        var clock = new Clock();
        var rooms = StartedRoom(clock);
        var (_, _, at) = rooms.DisconnectPlayer("host");
        clock.Advance(31);
        rooms.ExpireDisconnect("host", at!.Value);

        var state = rooms.StateForPlayer("g1")!;
        Assert.Equal(RoomPhases.Writing, state.Phase);
        Assert.Equal("g1", state.JudgeId);
        Assert.Contains(state.Players, p => p.Host && p.Connected);
    }

    [Fact]
    public void QuickPlay_HumanDisconnectKeepsRoomUntilGraceEnds()
    {
        var clock = new Clock();
        var rooms = new RoomService(() => "7777", () => clock.Now, _ => 0);
        rooms.QuickPlay("me", new PlayerIdentity("me-user", "امیرمهدی", "atymri", null));
        rooms.QuickStep("7777");

        var (_, alive, at) = rooms.DisconnectPlayer("me");
        Assert.True(alive);
        Assert.False(rooms.IsQuickRoom("7777")); // مدیر پس‌زمینه در قطعی جلو نمی‌رود
        clock.Advance(8);

        // همان حساب به همان اتاق سریع برمی‌گردد؛ حساب دیگری با کد وارد نمی‌شود.
        Assert.False(rooms.JoinRoom("x", "7777",
            new PlayerIdentity("x-user", "x", "x", null)).Ok);
        var back = rooms.JoinRoom("me-new", "7777",
            new PlayerIdentity("me-user", "امیرمهدی", "atymri", null));
        Assert.True(back.Ok, back.Error);
        Assert.True(rooms.IsQuickRoom("7777"));

        // قطعی دوم و پایان مهلتش اتاق سریع را تمام می‌کند.
        var (_, _, at2) = rooms.DisconnectPlayer("me-new");
        clock.Advance(31);
        var (_, aliveAfter) = rooms.ExpireDisconnect("me-new", at2!.Value);
        Assert.False(aliveAfter);
        Assert.Null(rooms.StateForPlayer("me-new"));
        Assert.NotNull(at);
    }
}
