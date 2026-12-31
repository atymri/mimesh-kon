using MimeshKon.Api.Rooms;
using Xunit;

namespace MimeshKon.Tests;

public class RoomServiceTests
{
    private static PlayerIdentity Id(string id, string name) => new(id + "-user", name, id, null);
    private static RoomService ServiceWithCodes(params string[] codes)
    {
        var queue = new Queue<string>(codes);
        return new RoomService(() => queue.Count > 0 ? queue.Dequeue() : "9999");
    }

    [Fact]
    public void CreateRoom_GivesFourDigitCodeAndHostIsReady()
    {
        var rooms = new RoomService();
        var result = rooms.CreateRoom("host", Id("host", "امیرمهدی"));

        Assert.True(result.Ok);
        Assert.Equal("host", result.YouId);
        Assert.NotNull(result.State);
        Assert.Matches(@"^\d{4}$", result.State!.Code);
        var host = Assert.Single(result.State.Players);
        Assert.True(host.Host);
        Assert.True(host.Ready);
        Assert.Equal(RoomPhases.Lobby, result.State.Phase);
    }

    [Fact]
    public void CreateRoom_IdentityComesFromAccount()
    {
        var rooms = ServiceWithCodes("1234");
        var result = rooms.CreateRoom("host",
            new PlayerIdentity("u1", "امیرمهدی", "amir.mahdi", "/assets/profile/monkey-puppet.jpg"));
        Assert.True(result.Ok, result.Error);
        var me = result.State!.Players.Single();
        Assert.Equal("host", me.Id);
        Assert.Equal("amir.mahdi", me.Username);
        Assert.Equal("/assets/profile/monkey-puppet.jpg", me.AvatarUrl);
    }

    [Fact]
    public void JoinRoom_SameAccountReconnectsToSameSeat()
    {
        var rooms = ServiceWithCodes("1234");
        rooms.CreateRoom("host", Id("host", "میزبان"));
        rooms.JoinRoom("g1", "1234", Id("g1", "سارا"));
        var again = rooms.JoinRoom("g1-new-connection", "1234", Id("g1", "سارا"));
        Assert.True(again.Ok, again.Error);
        Assert.Equal(2, again.State!.Players.Count);
        Assert.Contains(again.State.Players, p => p.Id == "g1-new-connection");
    }

    [Fact]
    public void CreateRoom_CodeCollisionRetries()
    {
        var rooms = ServiceWithCodes("1234", "1234", "5678");
        var first = rooms.CreateRoom("h1", Id("h1", "الف"));
        var second = rooms.CreateRoom("h2", Id("h2", "ب"));
        Assert.Equal("1234", first.State!.Code);
        Assert.Equal("5678", second.State!.Code);
    }

    [Fact]
    public void JoinRoom_WrongCodeIsPersianError()
    {
        var rooms = ServiceWithCodes("1234");
        rooms.CreateRoom("host", Id("host", "میزبان"));
        var result = rooms.JoinRoom("g1", "0000", Id("g1", "مهمان"));
        Assert.False(result.Ok);
        Assert.Contains("پیدا نشد", result.Error);
    }

    [Fact]
    public void JoinRoom_BadCodeFormatIsPersianError()
    {
        var rooms = new RoomService();
        var result = rooms.JoinRoom("g1", "12", Id("g1", "مهمان"));
        Assert.False(result.Ok);
        Assert.Contains("چهار رقم", result.Error);
    }

    [Fact]
    public void JoinRoom_AddsPlayerNotReadyAndNotHost()
    {
        var rooms = ServiceWithCodes("1234");
        rooms.CreateRoom("host", Id("host", "میزبان"));
        var result = rooms.JoinRoom("g1", "1234", Id("g1", "سارا"));

        Assert.True(result.Ok);
        Assert.Equal(2, result.State!.Players.Count);
        var guest = result.State.Players.Single(p => p.Id == "g1");
        Assert.False(guest.Host);
        Assert.False(guest.Ready);
    }

    [Fact]
    public void JoinRoom_FullRoomIsRejected()
    {
        var rooms = ServiceWithCodes("1234");
        rooms.CreateRoom("host", Id("host", "میزبان"));
        for (var i = 1; i < RoomService.MaxPlayers; i++)
            Assert.True(rooms.JoinRoom($"g{i}", "1234", Id($"g{i}", $"بازیکن{i}")).Ok);

        var result = rooms.JoinRoom("extra", "1234", Id("extra", "اضافی"));
        Assert.False(result.Ok);
        Assert.Contains("پره", result.Error);
    }

    [Fact]
    public void ToggleReady_FlipsAndReturnsState()
    {
        var rooms = ServiceWithCodes("1234");
        rooms.CreateRoom("host", Id("host", "میزبان"));
        rooms.JoinRoom("g1", "1234", Id("g1", "سارا"));

        Assert.Equal("1234", rooms.ToggleReady("g1"));
        Assert.True(rooms.StateForPlayer("g1")!.Players.Single(p => p.Id == "g1").Ready);
        Assert.Equal("1234", rooms.ToggleReady("g1"));
        Assert.False(rooms.StateForPlayer("g1")!.Players.Single(p => p.Id == "g1").Ready);
        Assert.Null(rooms.ToggleReady("nobody"));
    }

    [Fact]
    public void StartGame_RequiresHostMinPlayersAndAllReady()
    {
        var rooms = ServiceWithCodes("1234");
        rooms.CreateRoom("host", Id("host", "میزبان"));
        rooms.JoinRoom("g1", "1234", Id("g1", "سارا"));

        var tooFew = rooms.StartGame("host");
        Assert.False(tooFew.Ok);
        Assert.Contains("حداقل", tooFew.Error);

        rooms.JoinRoom("g2", "1234", Id("g2", "رضا"));
        var notReady = rooms.StartGame("host");
        Assert.False(notReady.Ok);
        Assert.Contains("آماده", notReady.Error);
        Assert.Contains("سارا", notReady.Error);
        Assert.Contains("رضا", notReady.Error);

        rooms.ToggleReady("g1");
        rooms.ToggleReady("g2");
        var notHost = rooms.StartGame("g1");
        Assert.False(notHost.Ok);
        Assert.Contains("میزبان", notHost.Error);

        var started = rooms.StartGame("host");
        Assert.True(started.Ok);
        Assert.Equal(RoomPhases.Writing, started.State!.Phase);
    }

    [Fact]
    public void JoinRoom_AfterStartIsRejected()
    {
        var rooms = ServiceWithCodes("1234");
        rooms.CreateRoom("host", Id("host", "میزبان"));
        rooms.JoinRoom("g1", "1234", Id("g1", "سارا"));
        rooms.JoinRoom("g2", "1234", Id("g2", "رضا"));
        rooms.ToggleReady("g1");
        rooms.ToggleReady("g2");
        rooms.StartGame("host");

        var late = rooms.JoinRoom("late", "1234", Id("late", "دیرآمده"));
        Assert.False(late.Ok);
        Assert.Contains("شروع شده", late.Error);
    }

    [Fact]
    public void RemovePlayer_InLobbyRemovesAndPromotesNextHost()
    {
        var rooms = ServiceWithCodes("1234");
        rooms.CreateRoom("host", Id("host", "میزبان"));
        rooms.JoinRoom("g1", "1234", Id("g1", "سارا"));
        rooms.JoinRoom("g2", "1234", Id("g2", "رضا"));

        var (code, alive) = rooms.RemovePlayer("host");
        Assert.Equal("1234", code);
        Assert.True(alive);
        var state = rooms.StateForPlayer("g1")!;
        Assert.Equal(2, state.Players.Count);
        var newHost = state.Players.Single(p => p.Host);
        Assert.Equal("g1", newHost.Id);
        Assert.True(newHost.Ready);
    }

    [Fact]
    public void RemovePlayer_LastPlayerDeletesRoom()
    {
        var rooms = ServiceWithCodes("1234");
        rooms.CreateRoom("host", Id("host", "میزبان"));
        var (code, alive) = rooms.RemovePlayer("host");
        Assert.Equal("1234", code);
        Assert.False(alive);

        var join = rooms.JoinRoom("g1", "1234", Id("g1", "سارا"));
        Assert.False(join.Ok);
        Assert.Contains("پیدا نشد", join.Error);
    }

    [Fact]
    public void RemovePlayer_AfterStartKeepsPlayerMarkedDisconnected()
    {
        var rooms = ServiceWithCodes("1234");
        rooms.CreateRoom("host", Id("host", "میزبان"));
        rooms.JoinRoom("g1", "1234", Id("g1", "سارا"));
        rooms.JoinRoom("g2", "1234", Id("g2", "رضا"));
        rooms.ToggleReady("g1");
        rooms.ToggleReady("g2");
        rooms.StartGame("host");

        var (_, alive) = rooms.RemovePlayer("g1");
        Assert.True(alive);
        var state = rooms.StateForPlayer("host")!;
        var dropped = state.Players.Single(p => p.Id == "g1");
        Assert.False(dropped.Connected);
        Assert.Equal(3, state.Players.Count);
    }

    [Fact]
    public void CreateRoom_WhileInAnotherRoomLeavesOldRoom()
    {
        var rooms = ServiceWithCodes("1111", "2222");
        rooms.CreateRoom("host", Id("host", "میزبان"));
        rooms.JoinRoom("g1", "1111", Id("g1", "سارا"));

        var moved = rooms.CreateRoom("g1", Id("g1", "سارا"));
        Assert.Equal("2222", moved.State!.Code);
        var oldRoom = rooms.StateForPlayer("host");
        Assert.Single(oldRoom!.Players);
    }

    [Fact]
    public void JoinRoom_BruteForceCodeGuessingIsThrottled()
    {
        var rooms = ServiceWithCodes("1234");
        rooms.CreateRoom("host", Id("host", "میزبان"));
        for (var i = 0; i < 10; i++)
            Assert.False(rooms.JoinRoom("attacker", "0000", Id("attacker", "مهاجم")).Ok);
        var blocked = rooms.JoinRoom("attacker", "1234", Id("attacker", "مهاجم"));
        Assert.False(blocked.Ok);
        Assert.Contains("یه دقیقه صبر کن", blocked.Error);
        // اتصال دیگری با کد درست هنوز وارد می‌شود.
        Assert.True(rooms.JoinRoom("guest", "1234", Id("guest", "مهمان")).Ok);
    }
    [Fact]
    public void SameAccount_CannotHoldManyRoomsAtOnce()
    {
        var rooms = ServiceWithCodes("1111", "2222", "3333");
        rooms.CreateRoom("conn1", Id("same", "الف"));
        rooms.CreateRoom("conn2", Id("same", "الف"));
        // اتاق اول با ورود دوم همان حساب از بین رفته است.
        Assert.Null(rooms.StateForPlayer("conn1"));
        Assert.Single(rooms.CodesOfUser("same-user"));
    }

    [Fact]
    public void JoinRoom_FromAnotherRoomLeavesNoGhost()
    {
        var rooms = ServiceWithCodes("1111", "2222");
        rooms.CreateRoom("host1", Id("host1", "میزبان۱"));
        rooms.JoinRoom("g1", "1111", Id("g1", "سارا"));
        rooms.CreateRoom("host2", Id("host2", "میزبان۲"));
        var joined = rooms.JoinRoom("g1-new", "2222", Id("g1", "سارا"));
        Assert.True(joined.Ok, joined.Error);
        var oldRoom = rooms.StateForPlayer("host1");
        Assert.Single(oldRoom!.Players);
    }
}
