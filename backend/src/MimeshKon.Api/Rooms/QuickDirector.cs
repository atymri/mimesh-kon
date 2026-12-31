using System.Security.Cryptography;
using Microsoft.AspNetCore.SignalR;
using MimeshKon.Api.Hubs;

namespace MimeshKon.Api.Rooms;

// حلقهٔ پس‌زمینهٔ «بازی سریع»: قدم‌های اتاق را با تأخیرهای طبیعی جلو می‌برد
// تا ورود بازیکن‌ها، نوشتن جمله، فرستادن کارت و داوری مثل آدم واقعی طول بکشد.
// برای هر اتاق یک حلقه؛ با رفتن کاربر یا تمام‌شدن کار، حلقه خودش می‌خوابد.
public sealed class QuickDirector(RoomService rooms, IHubContext<RoomHub> hub)
{
    private readonly object _gate = new();
    private readonly HashSet<string> _running = new();

    public void EnsureRunning(string code)
    {
        lock (_gate)
        {
            if (!_running.Add(code)) return;
        }
        _ = Task.Run(() => LoopAsync(code));
    }

    private async Task LoopAsync(string code)
    {
        try
        {
            while (rooms.IsQuickRoom(code))
            {
                var phase = rooms.StatesForRoom(code).FirstOrDefault().State?.Phase;
                await Task.Delay(DelayFor(phase));
                if (!rooms.IsQuickRoom(code)) break;
                if (rooms.QuickStep(code))
                    await BroadcastAsync(code);
            }
        }
        catch
        {
            // حلقهٔ یک اتاق نباید کل سرور را بخواباند؛ اتاق با رفتن کاربر پاک می‌شود.
        }
        finally
        {
            lock (_gate) _running.Remove(code);
        }
    }

    private async Task BroadcastAsync(string code)
    {
        foreach (var (playerId, state) in rooms.StatesForRoom(code))
            await hub.Clients.Client(playerId).SendAsync("RoomUpdated", state);
    }

    // تأخیر هر قدم؛ ورود همهٔ بازیکن‌ها روی هم حدود ۳ تا ۸ ثانیه طول می‌کشد.
    private static int DelayFor(string? phase) => phase switch
    {
        RoomPhases.Searching => RandomNumberGenerator.GetInt32(800, 1700),
        RoomPhases.Lobby => RandomNumberGenerator.GetInt32(600, 1200),
        RoomPhases.Writing => RandomNumberGenerator.GetInt32(2800, 5200),
        RoomPhases.Submit => RandomNumberGenerator.GetInt32(1000, 2600),
        RoomPhases.Judging => RandomNumberGenerator.GetInt32(2600, 4600),
        RoomPhases.Result => 3700,
        _ => 1200,
    };
}
