using Microsoft.AspNetCore.SignalR;
using MimeshKon.Api.Rooms;

namespace MimeshKon.Api.Hubs;

// هاب اتاق: شناسهٔ بازیکن همان شناسهٔ اتصال SignalR است (فاز ۱، بدون حساب کاربری).
// خطاها به‌صورت نتیجهٔ فارسی برمی‌گردند، نه استثنا، تا فرانت همان را نشان بدهد.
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
            await BroadcastAsync(result.State);
        }
        return result;
    }

    public async Task ToggleReady()
    {
        var state = rooms.ToggleReady(Context.ConnectionId);
        if (state is not null)
            await BroadcastAsync(state);
    }

    public async Task<RoomResultDto> StartGame()
    {
        var result = rooms.StartGame(Context.ConnectionId);
        if (result.Ok && result.State is not null)
            await BroadcastAsync(result.State);
        return result;
    }

    public async Task LeaveRoom()
    {
        var (code, state) = rooms.RemovePlayer(Context.ConnectionId);
        if (code is not null)
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, code);
        if (state is not null)
            await BroadcastAsync(state);
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        var (code, state) = rooms.RemovePlayer(Context.ConnectionId);
        if (code is not null && state is not null)
            await BroadcastAsync(state);
        await base.OnDisconnectedAsync(exception);
    }

    private Task BroadcastAsync(RoomStateDto state) =>
        Clients.Group(state.Code).SendAsync("RoomUpdated", state);
}
