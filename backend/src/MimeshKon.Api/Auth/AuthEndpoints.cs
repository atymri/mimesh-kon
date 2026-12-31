using System.Security.Claims;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace MimeshKon.Api.Auth;

public sealed record LoginRequest(string? Username, string? Password);
public sealed record ChangePasswordRequest(string? CurrentPassword, string? NewPassword);
public sealed record UserDto(string Id, string DisplayName, string Username, string? AvatarUrl,
    string AvatarKind, string? AvatarMeme);
public sealed record AuthDto(string AccessToken, int ExpiresInSeconds, UserDto User);

public static partial class AuthEndpoints
{
    public const string RefreshCookie = "mk_refresh";
    private const int MaxAvatarBytes = 1024 * 1024;

    // همان ۱۰ میم پروفایل موکاپ نهایی؛ اسم فایل‌ها در assets/profile.
    public static readonly string[] ProfileMemes =
    [
        "hide-the-pain-harold", "leonardo-dicaprio-cheers", "megamind-no-bitches",
        "monkey-puppet", "mocking-spongebob", "this-is-fine",
        "gus-fring-we-are-not-the-same",
        "charlie-conspiracy-always-sunny-in-philidelphia",
        "ancient-aliens", "grandma-finds-the-internet",
    ];

    [GeneratedRegex("^[A-Za-z0-9._-]{3,24}$")]
    private static partial Regex UsernameRegex();

    public static void MapAuth(this WebApplication app)
    {
        var auth = app.MapGroup("/api/auth");

        auth.MapPost("/register", RegisterAsync).RequireRateLimiting("auth");
        auth.MapPost("/login", LoginAsync).RequireRateLimiting("auth");
        auth.MapPost("/refresh", RefreshAsync).RequireRateLimiting("auth-light");
        auth.MapPost("/logout", LogoutAsync).RequireRateLimiting("auth-light");
        auth.MapGet("/me", MeAsync).RequireAuthorization().RequireRateLimiting("auth-light");
        auth.MapPut("/profile", UpdateProfileAsync).RequireAuthorization()
            .RequireRateLimiting("auth-light").DisableAntiforgery();
        auth.MapPost("/change-password", ChangePasswordAsync).RequireAuthorization()
            .RequireRateLimiting("auth");

        app.MapGet("/api/users/{id}/avatar", AvatarAsync);
    }

    // هش ثابت برای یکسان‌سازی زمان پاسخ ورود ناموفق.
    private const string DummyHash =
        "AQAAAAEAAYagAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";

    // نویسه‌های کنترلی و جهت‌نما (مثل RLO) از اسم نمایشی حذف می‌شوند تا چیدمان صفحه به‌هم نریزد.
    private static string CleanName(string? raw) => new string((raw ?? "")
        .Where(c => !char.IsControl(c) && c is not ('\u202A' or '\u202B' or '\u202C'
            or '\u202D' or '\u202E' or '\u2066' or '\u2067' or '\u2068' or '\u2069'
            or '\u200E' or '\u200F' or '\uFEFF'))
        .ToArray()).Trim();

    private static UserDto ToDto(AppUser u) =>
        new(u.Id, u.DisplayName, u.UserName ?? "", u.AvatarUrl, u.AvatarKind, u.AvatarMeme);

    private static IResult Error(string message, string field = "", int status = 400) =>
        Results.Json(new { error = message, field }, statusCode: status);

    private static async Task<IResult> RegisterAsync(HttpRequest request,
        UserManager<AppUser> users, TokenService tokens)
    {
        if (!OriginAllowed(request)) return Error("دوباره بزن.");
        if (!request.HasFormContentType)
            return Error("اطلاعات اکانت کامل نیست.");
        var form = await request.ReadFormAsync();
        var displayName = CleanName(form["displayName"].ToString());
        var username = (form["username"].ToString() ?? "").Trim();
        var password = form["password"].ToString() ?? "";
        var avatarMeme = form["avatarMeme"].ToString();
        var file = form.Files.GetFile("avatar");

        if (displayName.Length is 0 or > 30)
            return Error("اسمت رو بنویس.", "displayName");
        if (!UsernameRegex().IsMatch(username))
            return Error("نام کاربری باید ۳ تا ۲۴ حرف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد.", "username");
        if (password.Length < 8)
            return Error("رمز باید حداقل ۸ حرف باشد.", "password");
        if (password.Length > 128)
            return Error("رمز خیلی طولانیه.", "password");
        if (await users.FindByNameAsync(username) is not null)
            return Error("این نام کاربری گرفته شده. یکی دیگه انتخاب کن.", "username", 409);

        var user = new AppUser { UserName = username, DisplayName = displayName };
        var avatarError = await ApplyAvatarAsync(user, avatarMeme, file);
        if (avatarError is not null) return avatarError;

        var created = await users.CreateAsync(user, password);
        if (!created.Succeeded)
        {
            if (created.Errors.Any(e => e.Code.Contains("DuplicateUserName")))
                return Error("این نام کاربری گرفته شده. یکی دیگه انتخاب کن.", "username", 409);
            if (created.Errors.Any(e => e.Code.StartsWith("Password")))
                return Error("رمز باید حداقل ۸ حرف باشد.", "password");
            return Error("اکانت ساخته نشد. دوباره بزن.");
        }
        return await IssueAsync(request, tokens, user, 201);
    }

    private static async Task<IResult> LoginAsync(LoginRequest body,
        UserManager<AppUser> users, TokenService tokens, HttpRequest request)
    {
        if (!OriginAllowed(request))
            return Error("نام کاربری یا رمز اشتباهه.", "password", 401);
        var username = (body.Username ?? "").Trim();
        var user = username.Length == 0 ? null : await users.FindByNameAsync(username);
        // پیام برای نام کاربری ناموجود و رمز اشتباه یکی است تا معلوم نشود کدام اکانت وجود دارد؛
        // برای ناموجود هم یک هش الکی بررسی می‌شود تا زمان پاسخ لو ندهد.
        if (user is null || (body.Password ?? "").Length > 128)
        {
            users.PasswordHasher.VerifyHashedPassword(
                new AppUser(), DummyHash, body.Password ?? "");
            return Error("نام کاربری یا رمز اشتباهه.", "password", 401);
        }
        if (await users.IsLockedOutAsync(user))
            return Error("به‌خاطر تلاش‌های ناموفق، حسابت موقتاً قفل شده. چند دقیقه دیگه دوباره بزن.", "password", 423);
        if (!await users.CheckPasswordAsync(user, body.Password ?? ""))
        {
            await users.AccessFailedAsync(user);
            if (await users.IsLockedOutAsync(user))
                return Error("به‌خاطر تلاش‌های ناموفق، حسابت موقتاً قفل شده. چند دقیقه دیگه دوباره بزن.", "password", 423);
            return Error("نام کاربری یا رمز اشتباهه.", "password", 401);
        }
        await users.ResetAccessFailedCountAsync(user);
        return await IssueAsync(request, tokens, user, 200);
    }

    private static async Task<IResult> RefreshAsync(HttpRequest request, TokenService tokens)
    {
        if (!OriginAllowed(request)) return Error("نشستت تموم شده، دوباره وارد شو.", "", 401);
        var raw = request.Cookies[RefreshCookie];
        var (user, newRaw) = await tokens.RotateRefreshTokenAsync(raw);
        if (user is null || newRaw is null)
        {
            ClearRefreshCookie(request);
            return Error("نشستت تموم شده، دوباره وارد شو.", "", 401);
        }
        SetRefreshCookie(request, newRaw);
        return Results.Ok(new AuthDto(tokens.CreateAccessToken(user),
            (int)TokenService.AccessLifetime.TotalSeconds, ToDto(user)));
    }

    private static async Task<IResult> LogoutAsync(HttpRequest request, TokenService tokens)
    {
        if (!OriginAllowed(request)) return Results.Ok(new { ok = true });
        await tokens.RevokeRefreshTokenAsync(request.Cookies[RefreshCookie]);
        ClearRefreshCookie(request);
        return Results.Ok(new { ok = true });
    }

    private static async Task<IResult> MeAsync(ClaimsPrincipal principal, UserManager<AppUser> users)
    {
        var user = await users.GetUserAsync(principal);
        return user is null ? Error("دوباره وارد شو.", "", 401) : Results.Ok(ToDto(user));
    }

    private static async Task<IResult> UpdateProfileAsync(HttpRequest request,
        ClaimsPrincipal principal, UserManager<AppUser> users)
    {
        var user = await users.GetUserAsync(principal);
        if (user is null) return Error("دوباره وارد شو.", "", 401);
        if (!request.HasFormContentType) return Error("اطلاعات کامل نیست.");
        var form = await request.ReadFormAsync();
        var displayName = CleanName(form["displayName"].ToString());
        if (displayName.Length is 0 or > 30) return Error("اسمت رو بنویس.", "displayName");
        var avatarError = await ApplyAvatarAsync(user, form["avatarMeme"].ToString(),
            form.Files.GetFile("avatar"), keepWhenEmpty: form["avatarMeme"].ToString() != "none");
        if (avatarError is not null) return avatarError;
        user.DisplayName = displayName;
        var updated = await users.UpdateAsync(user);
        return updated.Succeeded ? Results.Ok(ToDto(user)) : Error("ذخیره نشد. دوباره بزن.");
    }

    private static async Task<IResult> ChangePasswordAsync(ChangePasswordRequest body,
        ClaimsPrincipal principal, UserManager<AppUser> users, TokenService tokens,
        HttpRequest request)
    {
        var user = await users.GetUserAsync(principal);
        if (user is null) return Error("دوباره وارد شو.", "", 401);
        if ((body.NewPassword ?? "").Length < 8)
            return Error("رمز جدید باید حداقل ۸ حرف باشد.", "newPassword");
        if ((body.NewPassword ?? "").Length > 128 || (body.CurrentPassword ?? "").Length > 128)
            return Error("رمز خیلی طولانیه.", "newPassword");
        var changed = await users.ChangePasswordAsync(user,
            body.CurrentPassword ?? "", body.NewPassword!);
        if (!changed.Succeeded)
        {
            // حدس رمز فعلی هم مثل ورود ناموفق شمرده می‌شود.
            await users.AccessFailedAsync(user);
            return Error("رمز فعلی اشتباهه.", "currentPassword", 401);
        }
        await users.ResetAccessFailedCountAsync(user);
        // با عوض شدن رمز، نشست‌های دیگر بسته می‌شوند و همین نشست کوکی تازه می‌گیرد
        // تا کاربر بی‌خبر بیرون نیفتد.
        await tokens.RevokeAllForUserAsync(user.Id);
        SetRefreshCookie(request, await tokens.CreateRefreshTokenAsync(user));
        return Results.Ok(new { ok = true });
    }

    private static async Task<IResult> AvatarAsync(string id, AppDbContext db, HttpRequest request)
    {
        var user = await db.Users.AsNoTracking()
            .Where(u => u.Id == id)
            .Select(u => new { u.AvatarData, u.AvatarContentType })
            .FirstOrDefaultAsync();
        if (user?.AvatarData is null || user.AvatarContentType is null)
            return Results.NotFound();
        // آدرس عکس شمارهٔ نسخه دارد، پس یک هفته کش می‌شود و هر بار از دیتابیس خوانده نمی‌شود.
        request.HttpContext.Response.Headers.CacheControl = "public,max-age=604800,immutable";
        return Results.File(user.AvatarData, user.AvatarContentType);
    }

    private static async Task<IResult?> ApplyAvatarAsync(AppUser user, string? avatarMeme,
        IFormFile? file, bool keepWhenEmpty = false)
    {
        if (file is not null && file.Length > 0)
        {
            if (file.Length > MaxAvatarBytes)
                return Error("عکس پروفایل خیلی بزرگه؛ حداکثر یک مگابایت.", "avatar");
            using var ms = new MemoryStream();
            await file.CopyToAsync(ms);
            var bytes = ms.ToArray();
            var type = SniffImageType(bytes);
            if (type is null)
                return Error("این فایل عکس نیست؛ JPG یا PNG یا WebP بفرست.", "avatar");
            user.AvatarKind = "upload";
            user.AvatarMeme = null;
            user.AvatarData = bytes;
            user.AvatarContentType = type;
            user.AvatarUpdatedUtc = DateTimeOffset.UtcNow;
            return null;
        }
        if (!string.IsNullOrWhiteSpace(avatarMeme) && avatarMeme != "none")
        {
            if (!ProfileMemes.Contains(avatarMeme))
                return Error("این عکس پروفایل پیدا نشد.", "avatar");
            user.AvatarKind = "meme";
            user.AvatarMeme = avatarMeme;
            user.AvatarData = null;
            user.AvatarContentType = null;
            user.AvatarUpdatedUtc = DateTimeOffset.UtcNow;
            return null;
        }
        if (avatarMeme == "none" || !keepWhenEmpty)
        {
            user.AvatarKind = "none";
            user.AvatarMeme = null;
            user.AvatarData = null;
            user.AvatarContentType = null;
            user.AvatarUpdatedUtc = DateTimeOffset.UtcNow;
        }
        return null;
    }

    // نوع عکس از خود بایت‌ها خوانده می‌شود، نه از پسوند یا هدر ارسالی.
    private static string? SniffImageType(byte[] b)
    {
        if (b.Length >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return "image/jpeg";
        if (b.Length >= 8 && b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47)
            return "image/png";
        if (b.Length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
            && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        return null;
    }

    private static async Task<IResult> IssueAsync(HttpRequest request, TokenService tokens,
        AppUser user, int status)
    {
        var raw = await tokens.CreateRefreshTokenAsync(user);
        SetRefreshCookie(request, raw);
        return Results.Json(new AuthDto(tokens.CreateAccessToken(user),
            (int)TokenService.AccessLifetime.TotalSeconds, ToDto(user)), statusCode: status);
    }

    // کوکی رفرش روی مبدأ خارجی SameSite=None است؛ درخواست کوکی‌محور فقط از
    // مبدأ خودمان یا مبدأ مجاز فرانت پذیرفته می‌شود تا سایت دیگری نشست را نچرخاند.
    private static bool OriginAllowed(HttpRequest request)
    {
        var origin = request.Headers.Origin.ToString();
        if (string.IsNullOrEmpty(origin)) return true;
        if (!Uri.TryCreate(origin, UriKind.Absolute, out var uri)) return false;
        if (string.Equals(uri.Host, request.Host.Host, StringComparison.OrdinalIgnoreCase))
            return true;
        var allowed = request.HttpContext.RequestServices
            .GetRequiredService<IConfiguration>().GetSection("Cors:Origins").Get<string[]>()
            ?? ["https://atymri.github.io", "http://localhost:8000", "http://127.0.0.1:8000"];
        return allowed.Contains(origin.TrimEnd('/'), StringComparer.OrdinalIgnoreCase);
    }

    // رفرش‌توکن در کوکی HttpOnly است؛ جاوااسکریپت به آن دسترسی ندارد.
    // فرانت روی GitHub Pages دامنهٔ دیگری دارد؛ کوکی Strict آنجا فرستاده نمی‌شود.
    // برای مبدأ خارجیِ مجاز SameSite=None با Secure لازم است، هم‌مبدأ Strict می‌ماند.
    private static (SameSiteMode Mode, bool Secure) CookiePolicy(HttpRequest request)
    {
        var origin = request.Headers.Origin.ToString();
        var crossSite = !string.IsNullOrEmpty(origin)
            && Uri.TryCreate(origin, UriKind.Absolute, out var uri)
            && !string.Equals(uri.Host, request.Host.Host, StringComparison.OrdinalIgnoreCase)
            && OriginAllowed(request);
        var local = request.Host.Host is "localhost" or "127.0.0.1";
        return crossSite
            ? (SameSiteMode.None, true)
            : (SameSiteMode.Strict, request.IsHttps || !local);
    }

    private static void SetRefreshCookie(HttpRequest request, string raw)
    {
        var (mode, secure) = CookiePolicy(request);
        request.HttpContext.Response.Cookies.Append(RefreshCookie, raw, new CookieOptions
        {
            HttpOnly = true,
            Secure = secure,
            SameSite = mode,
            Path = "/api/auth",
            MaxAge = TokenService.RefreshLifetime,
            IsEssential = true,
        });
    }

    private static void ClearRefreshCookie(HttpRequest request)
    {
        var (mode, secure) = CookiePolicy(request);
        request.HttpContext.Response.Cookies.Delete(RefreshCookie, new CookieOptions
        {
            HttpOnly = true,
            Secure = secure,
            SameSite = mode,
            Path = "/api/auth",
        });
    }
}
