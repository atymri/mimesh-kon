using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using MimeshKon.Api.Auth;
using MimeshKon.Api.Hubs;
using MimeshKon.Api.Rooms;

var builder = WebApplication.CreateBuilder(args);

// Railway و Render پورت را با متغیر محیطی PORT می‌دهند؛ روی MonsterASP/IIS این متغیر نیست.
var port = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(port))
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");

// سقف آپلود عکس پروفایل یک مگابایت است؛ بدنهٔ درخواست کمی بیشتر جا دارد.
builder.WebHost.ConfigureKestrel(o => o.Limits.MaxRequestBodySize = 2 * 1024 * 1024);
// روی IIS سقف Kestrel اعمال نمی‌شود؛ سقف فرم چندبخشی هم همان دو مگابایت است.
builder.Services.Configure<Microsoft.AspNetCore.Http.Features.FormOptions>(o =>
    o.MultipartBodyLengthLimit = 2 * 1024 * 1024);

// دیتابیس SQLite داخل App_Data است: روی هاست رایگان سبک است، به ساخت دیتابیس در پنل
// نیاز ندارد و فایلش با آپلود زیپ تازه پاک نمی‌شود. مسیر با ConnectionStrings__Default عوض می‌شود.
var connectionString = builder.Configuration.GetConnectionString("Default");
if (string.IsNullOrWhiteSpace(connectionString))
{
    var dataDir = Path.Combine(builder.Environment.ContentRootPath, "App_Data");
    Directory.CreateDirectory(dataDir);
    connectionString = $"Data Source={Path.Combine(dataDir, "mimesh.db")}";
}
builder.Services.AddDbContext<AppDbContext>(o => o.UseSqlite(connectionString));

// حساب کاربری با Microsoft Identity: هش رمز، نام کاربری یکتا و قفل بعد از تلاش ناموفق.
builder.Services.AddIdentityCore<AppUser>(options =>
    {
        options.Password.RequiredLength = 8;
        options.Password.RequireDigit = false;
        options.Password.RequireLowercase = false;
        options.Password.RequireUppercase = false;
        options.Password.RequireNonAlphanumeric = false;
        options.Lockout.MaxFailedAccessAttempts = 5;
        options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
        options.Lockout.AllowedForNewUsers = true;
        options.User.RequireUniqueEmail = false;
        options.User.AllowedUserNameCharacters =
            "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-";
    })
    .AddEntityFrameworkStores<AppDbContext>();

builder.Services.AddScoped<TokenService>();

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer();
builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Configure<TokenService>((options, tokens) =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = TokenService.Issuer,
            ValidateAudience = true,
            ValidAudience = TokenService.Audience,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30),
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = tokens.SigningKey,
            ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
            NameClaimType = ClaimTypes.Name,
        };
        // SignalR توکن را در کوئری access_token می‌فرستد، چون هدر در WebSocket نمی‌شود.
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                var accessToken = context.Request.Query["access_token"];
                if (!string.IsNullOrEmpty(accessToken)
                    && context.HttpContext.Request.Path.StartsWithSegments("/hubs"))
                    context.Token = accessToken;
                return Task.CompletedTask;
            },
        };
    });
builder.Services.AddAuthorization();

// محدودیت نرخ جدا برای هر IP: ورود و ثبت‌نام سخت‌گیرانه‌تر، بقیهٔ حساب سبک‌تر
// تا رفرش نشست و پروفایل روی IP مشترک (دانشگاه، NAT) قفل نشوند.
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("auth", context =>
        RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 30,
                Window = TimeSpan.FromMinutes(5),
                QueueLimit = 0,
            }));
    options.AddPolicy("auth-light", context =>
        RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 240,
                Window = TimeSpan.FromMinutes(5),
                QueueLimit = 0,
            }));
});

builder.Services.AddSingleton<RoomService>();
builder.Services.AddSingleton<QuickDirector>();
builder.Services.AddSignalR(options =>
{
    // پیام‌ها کوچک‌اند؛ سقف پایین یعنی حافظهٔ کمتر روی پلن ۲۵۶ مگابایتی.
    options.MaximumReceiveMessageSize = 16 * 1024;
    options.KeepAliveInterval = TimeSpan.FromSeconds(15);
    options.ClientTimeoutInterval = TimeSpan.FromSeconds(45);
});

// مبدأهای مجاز فرانت؛ با Cors__Origins__0 و ... از محیط هم قابل تغییر است.
var corsOrigins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>()
    ?? ["https://atymri.github.io"];
builder.Services.AddCors(options =>
{
    options.AddPolicy("frontend", policy => policy
        .WithOrigins(corsOrigins)
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials());
});

var app = builder.Build();

// مهاجرت نسخه‌دار دیتابیس در شروع؛ دیتابیس موجود و حساب‌هایش حفظ می‌شوند.
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    DatabaseMigrator.Migrate(db);
    // WAL و انتظار قفل: نوشتن هم‌زمان رفرش‌توکن‌ها روی SQLite خطای «database is locked» ندهد.
    db.Database.ExecuteSqlRaw("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;");
}

// هدرهای امنیتی پایه: عکس آپلودی به‌عنوان HTML خوانده نشود و صفحه داخل قاب سایت دیگری نرود.
app.Use(async (context, next) =>
{
    context.Response.Headers.XContentTypeOptions = "nosniff";
    context.Response.Headers["Referrer-Policy"] = "same-origin";
    context.Response.Headers["X-Frame-Options"] = "DENY";
    await next();
});

app.UseCors("frontend");
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

// فرانت از همین بک‌اند سرو می‌شود (wwwroot داخل خروجی publish) تا هم‌مبدأ باشد.
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    // عکس کارت‌ها فقط هنگام نیاز گرفته می‌شوند و یک هفته در مرورگر می‌مانند.
    OnPrepareResponse = ctx =>
    {
        if (ctx.Context.Request.Path.StartsWithSegments("/assets"))
            ctx.Context.Response.Headers.CacheControl = "public,max-age=604800";
    },
});

// برای بیدار کردن سرور خوابیده و چک سلامت دیپلوی؛ فرانت قبل از وصل شدن همین را می‌زند.
app.MapGet("/health", async (AppDbContext db) =>
    await db.Database.CanConnectAsync()
        ? Results.Ok(new { ok = true, service = "mimesh-kon" })
        : Results.Json(new { ok = false }, statusCode: 503));

app.MapAuth();
app.MapHub<RoomHub>("/hubs/room", o => o.CloseOnAuthenticationExpiration = true)
    .RequireAuthorization();

app.Run();

// برای تست یکپارچهٔ بک‌اند.
public partial class Program;
