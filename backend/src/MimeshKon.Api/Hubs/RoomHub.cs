using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using MimeshKon.Api.Rooms;

namespace MimeshKon.Api.Hubs;

// هاب اتاق و بازی: بدون ورود با حساب کاربری (JWT) هیچ‌کس وارد اتاق نمی‌شود.
// هویت بازیکن از ادعاهای توکن می‌آید، نه از متن ارسالی فرانت.
// خطاها به‌صورت نتیجهٔ فارسی برمی‌گردند، نه استثنا، تا فرانت همان را نشان بدهد.
// وضعیت برای هر بازیکن جدا فرستاده می‌شود، چون دست هرکس فقط برای خودش است.
[Authorize]
public sealed class RoomHub(RoomService rooms, QuickDirector quick,
    IHubContext<RoomHub> hubContext) : Hub
{
    private PlayerIdentity Identity => new(
        Context.User?.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? Context.User?.FindFirstValue("sub") ?? "",
        Context.User?.FindFirstValue("displayName") ?? "",
        Context.User?.FindFirstValue(ClaimTypes.Name) ?? Context.User?.Identity?.Name ?? "",
        Context.User?.FindFirstValue("avatarUrl"));

    public async Task<RoomResultDto> CreateRoom(string? sentenceMode = null)
    {
        var oldCodes = rooms.CodesOfUser(Identity.UserId);
        var result = rooms.CreateRoom(Context.ConnectionId, Identity, sentenceMode);
        await BroadcastOldAsync(oldCodes, result.State?.Code);
        return result;
    }

    public async Task<RoomResultDto> QuickPlay()
    {
        var oldCodes = rooms.CodesOfUser(Identity.UserId);
        var result = rooms.QuickPlay(Context.ConnectionId, Identity);
        await BroadcastOldAsync(oldCodes, result.State?.Code);
        if (result.Ok && result.State is not null)
            quick.EnsureRunning(result.State.Code);
        return result;
    }

    public async Task<RoomResultDto> JoinRoom(string code)
    {
        var oldCodes = rooms.CodesOfUser(Identity.UserId);
        var result = rooms.JoinRoom(Context.ConnectionId, code, Identity);
        if (result.Ok && result.State is not null)
        {
            await BroadcastOldAsync(oldCodes, result.State.Code);
            await BroadcastAsync(result.State.Code);
            // برگشتن به بازی سریع بعد از قطعی کوتاه، مدیر پس‌زمینه را دوباره راه می‌اندازد.
            if (result.State.Quick)
                quick.EnsureRunning(result.State.Code);
        }
        return result;
    }

    // اتاق قبلی هم وضعیت تازه می‌گیرد تا فهرست بازیکن‌هایش کهنه نماند.
    private async Task BroadcastOldAsync(IReadOnlyList<string> oldCodes, string? newCode)
    {
        foreach (var code in oldCodes.Where(c => c != newCode))
            await BroadcastAsync(code);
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

    public async Task<RoomResultDto> RefreshSentenceOptions() =>
        await ActAsync(rooms.RefreshSentenceOptions(Context.ConnectionId));

    public async Task<RoomResultDto> SubmitCard(int card) =>
        await ActAsync(rooms.SubmitCard(Context.ConnectionId, card));

    public async Task<RoomResultDto> PickWinner(int slot) =>
        await ActAsync(rooms.PickWinner(Context.ConnectionId, slot));

    public async Task<RoomResultDto> Advance() => await ActAsync(rooms.Advance(Context.ConnectionId));

    public async Task<RoomResultDto> PlayAgain()
    {
        var result = await ActAsync(rooms.PlayAgain(Context.ConnectionId));
        if (result.Ok && result.State is not null && result.State.Quick)
            quick.EnsureRunning(result.State.Code);
        return result;
    }

    public async Task LeaveRoom()
    {
        var (code, alive) = rooms.RemovePlayer(Context.ConnectionId);
        if (code is not null && alive) await BroadcastAsync(code);
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        // قطعی کوتاه جای بازیکن را نگه می‌دارد؛ فقط اگر در مهلت برنگشت، رفتنش اعمال می‌شود.
        var playerId = Context.ConnectionId;
        var (code, alive, disconnectedAt) = rooms.DisconnectPlayer(playerId);
        if (code is not null && alive)
            await BroadcastAsync(code);
        if (code is not null && disconnectedAt is { } at)
            _ = ExpireLaterAsync(playerId, at);
        await base.OnDisconnectedAsync(exception);
    }

    private async Task ExpireLaterAsync(string playerId, DateTimeOffset disconnectedAt)
    {
        try
        {
            await Task.Delay(RoomService.ReconnectGrace + TimeSpan.FromMilliseconds(250));
            var (code, alive) = rooms.ExpireDisconnect(playerId, disconnectedAt);
            if (code is null || !alive) return;
            foreach (var (id, state) in rooms.StatesForRoom(code))
                await hubContext.Clients.Client(id).SendAsync("RoomUpdated", state);
            if (rooms.IsQuickRoom(code))
                quick.EnsureRunning(code);
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"Reconnect grace expiry: {ex.Message}");
        }
    }

    private async Task<RoomResultDto> ActAsync(RoomResultDto result)
    {
        if (result.Ok && result.State is not null)
            await BroadcastAsync(result.State.Code);
        return result;
    }

    private async Task BroadcastAsync(string code)
    {
        // یک بازیکن کند بقیه را نگه نمی‌دارد؛ نماها شمارهٔ ترتیبی دارند.
        await Task.WhenAll(rooms.StatesForRoom(code)
            .Select(x => Clients.Client(x.PlayerId).SendAsync("RoomUpdated", x.State)));
    }
}
