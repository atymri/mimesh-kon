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
                var before = rooms.QuickSnapshot(code);
                if (before is null) break;
                var phase = before.Split('|')[0];
                // خواب تکه‌تکه است تا تغییر فاز وسط خواب زود دیده شود و
                // نتیجه نه رد شود نه بی‌دلیل دو برابر بماند.
                var wait = DelayFor(phase);
                for (var waited = 0; waited < wait && rooms.QuickSnapshot(code) == before; waited += 200)
                    await Task.Delay(Math.Min(200, wait - waited));
                if (!rooms.IsQuickRoom(code)) break;
                // اگر کاربر وسط خواب مدیر جمله نوشت، کارت فرستاد یا برنده را انتخاب کرد،
                // قدم بعدی نباید با تأخیر وضعیت قبلی اجرا شود؛ از اول با وضعیت تازه می‌سنجیم.
                // همین جلوی ردشدن نتیجه وقتی کاربر قاضی است را می‌گیرد.
                if (rooms.QuickSnapshot(code) != before) continue;
                if (rooms.QuickStep(code, before))
                    await BroadcastAsync(code);
                else if (phase == RoomPhases.Result)
                    await Task.Delay(400);
            }
        }
        catch (Exception ex)
        {
            // حلقهٔ یک اتاق نباید کل سرور را بخواباند؛ ولی خطا هم بی‌صدا گم نمی‌شود.
            Console.Error.WriteLine($"QuickDirector {code}: {ex.Message}");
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
        RoomPhases.Result => 4600,
        _ => 1200,
    };
}
