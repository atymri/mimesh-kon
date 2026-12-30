using Microsoft.AspNetCore.SignalR;
using MimeshKon.Api.Rooms;

namespace MimeshKon.Api.Hubs;

// هاب اتاق و بازی: شناسهٔ بازیکن همان شناسهٔ اتصال SignalR است (بدون حساب کاربری).
// خطاها به‌صورت نتیجهٔ فارسی برمی‌گردند، نه استثنا، تا فرانت همان را نشان بدهد.
// وضعیت برای هر بازیکن جدا فرستاده می‌شود، چون دست هرکس فقط برای خودش است.
public sealed class RoomHub(RoomService rooms) : Hub
{
    public async Task<RoomResultDto> CreateRoom(string name)
    {
        var result = rooms.CreateRoom(Context.ConnectionId, name);
        if (result.Ok && result.State is not null)
            await Groups.AddToGroupAsync(Context.ConnectionId, result.State.Code);
        return result;
    }

    public async Task<RoomResultDto> JoinRoom(string code, string name)
    {
        var result = rooms.JoinRoom(Context.ConnectionId, code, name);
        if (result.Ok && result.State is not null)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, result.State.Code);
            await BroadcastAsync(result.State.Code);
        }
        return result;
    }

    public async Task ToggleReady()
    {
        var code = rooms.ToggleReady(Context.ConnectionId);
        if (code is not null)
            await BroadcastAsync(code);
    }

    public async Task<RoomResultDto> StartGame() => await ActAsync(rooms.StartGame(Context.ConnectionId));

    public async Task<RoomResultDto> SubmitSentence(string text) =>
        await ActAsync(rooms.SubmitSentence(Context.ConnectionId, text));

    public async Task<RoomResultDto> SubmitCard(int card) =>
        await ActAsync(rooms.SubmitCard(Context.ConnectionId, card));

    public async Task<RoomResultDto> PickWinner(string ownerId) =>
        await ActAsync(rooms.PickWinner(Context.ConnectionId, ownerId));

    public async Task<RoomResultDto> Advance() => await ActAsync(rooms.Advance(Context.ConnectionId));

    public async Task<RoomResultDto> PlayAgain() => await ActAsync(rooms.PlayAgain(Context.ConnectionId));

    public async Task LeaveRoom()
    {
        var (code, alive) = rooms.RemovePlayer(Context.ConnectionId);
        if (code is not null)
        {
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, code);
            if (alive) await BroadcastAsync(code);
        }
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        var (code, alive) = rooms.RemovePlayer(Context.ConnectionId);
        if (code is not null && alive)
            await BroadcastAsync(code);
        await base.OnDisconnectedAsync(exception);
    }

    private async Task<RoomResultDto> ActAsync(RoomResultDto result)
    {
        if (result.Ok && result.State is not null)
            await BroadcastAsync(result.State.Code);
        return result;
    }

    private async Task BroadcastAsync(string code)
    {
        foreach (var (playerId, state) in rooms.StatesForRoom(code))
            await Clients.Client(playerId).SendAsync("RoomUpdated", state);
    }
}
