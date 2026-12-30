using MimeshKon.Api.Hubs;
using MimeshKon.Api.Rooms;

var builder = WebApplication.CreateBuilder(args);

// Railway و Render پورت را با متغیر محیطی PORT می‌دهند؛ روی MonsterASP/IIS این متغیر نیست.
var port = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(port))
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");

builder.Services.AddSingleton<RoomService>();
builder.Services.AddSignalR(options =>
{
    // پیام‌ها کوچک‌اند؛ سقف پایین یعنی حافظهٔ کمتر روی پلن ۲۵۶ مگابایتی.
    options.MaximumReceiveMessageSize = 16 * 1024;
    options.KeepAliveInterval = TimeSpan.FromSeconds(15);
    options.ClientTimeoutInterval = TimeSpan.FromSeconds(45);
});

// مبدأهای مجاز فرانت؛ با Cors__Origins__0 و ... از محیط هم قابل تغییر است.
var corsOrigins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>()
    ?? ["https://atymri.github.io", "http://localhost:8000", "http://127.0.0.1:8000"];
builder.Services.AddCors(options =>
{
    options.AddPolicy("frontend", policy => policy
        .WithOrigins(corsOrigins)
        .AllowAnyHeader()
        .AllowAnyMethod());
});

var app = builder.Build();

app.UseCors("frontend");

// فرانت از همین بک‌اند سرو می‌شود (wwwroot داخل خروجی publish) تا هم‌مبدأ باشد
// و بدون انتظار برای HTTPS یا GitHub Pages، روی HTTP هم ساخت اتاق کار کند.
app.UseDefaultFiles();
app.UseStaticFiles();

// برای بیدار کردن سرور خوابیده و چک سلامت دیپلوی؛ فرانت قبل از وصل شدن همین را می‌زند.
app.MapGet("/health", () => Results.Ok(new { ok = true, service = "mimesh-kon" }));

app.MapHub<RoomHub>("/hubs/room");

app.Run();
