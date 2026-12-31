using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

namespace MimeshKon.Api.Auth;

// توکن دسترسی JWT کوتاه‌عمر (۱۵ دقیقه) و رفرش‌توکن چرخشی ۳۰روزه.
// کلید امضا از کانفیگ/محیط (Jwt__Key) می‌آید و هرگز در مخزن نیست؛
// اگر روی هاست تنظیم نشده باشد، یک کلید تصادفی در App_Data/jwt.key ساخته و نگه داشته می‌شود.
public sealed class TokenService(IConfiguration config, IWebHostEnvironment env, AppDbContext db)
{
    public const string Issuer = "mimesh-kon";
    public const string Audience = "mimesh-kon";
    public static readonly TimeSpan AccessLifetime = TimeSpan.FromMinutes(15);
    public static readonly TimeSpan RefreshLifetime = TimeSpan.FromDays(30);

    // کلید در کل پروسه یکی است؛ نمونهٔ جدا برای هر درخواست یعنی خواندن فایل هر بار
    // و در اولین اجرا دو کلید متفاوت و توکن‌های نامعتبر.
    private static SymmetricSecurityKey? _sharedKey;
    private static readonly object KeyGate = new();

    public SymmetricSecurityKey SigningKey
    {
        get
        {
            if (_sharedKey is not null) return _sharedKey;
            lock (KeyGate) return _sharedKey ??= LoadKey();
        }
    }

    private SymmetricSecurityKey LoadKey()
    {
        var configured = config["Jwt:Key"];
        if (!string.IsNullOrWhiteSpace(configured))
        {
            if (Encoding.UTF8.GetByteCount(configured) < 32)
                throw new InvalidOperationException("Jwt:Key باید حداقل ۳۲ بایت باشد.");
            return new SymmetricSecurityKey(Encoding.UTF8.GetBytes(configured));
        }
        var dir = Path.Combine(env.ContentRootPath, "App_Data");
        Directory.CreateDirectory(dir);
        var path = Path.Combine(dir, "jwt.key");
        if (File.Exists(path))
        {
            var existing = File.ReadAllBytes(path);
            if (existing.Length >= 32) return new SymmetricSecurityKey(existing);
        }
        var bytes = RandomNumberGenerator.GetBytes(64);
        File.WriteAllBytes(path, bytes);
        return new SymmetricSecurityKey(bytes);
    }

    public string CreateAccessToken(AppUser user)
    {
        var now = DateTime.UtcNow;
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id),
            new(JwtRegisteredClaimNames.UniqueName, user.UserName ?? ""),
            new("displayName", user.DisplayName),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N")),
        };
        if (user.AvatarUrl is not null) claims.Add(new Claim("avatarUrl", user.AvatarUrl));
        var token = new JwtSecurityToken(
            Issuer, Audience, claims,
            notBefore: now, expires: now.Add(AccessLifetime),
            signingCredentials: new SigningCredentials(SigningKey, SecurityAlgorithms.HmacSha256));
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    public async Task<string> CreateRefreshTokenAsync(AppUser user)
    {
        // پاک‌سازی: توکن‌های منقضی و باطل‌شدهٔ قدیمی همین کاربر انباشته نمی‌شوند.
        // مقایسهٔ DateTimeOffset روی SQLite به SQL ترجمه نمی‌شود؛ توکن‌های همین
        // کاربر کم‌اند و در حافظه پالایش می‌شوند.
        var now = DateTimeOffset.UtcNow;
        var cutoff = now.AddDays(-7);
        var stale = (await db.RefreshTokens
                .Where(t => t.UserId == user.Id).ToListAsync())
            .Where(t => t.ExpiresUtc < now
                || (t.RevokedUtc != null && t.RevokedUtc < cutoff))
            .ToList();
        db.RefreshTokens.RemoveRange(stale);
        var raw = Base64Url(RandomNumberGenerator.GetBytes(48));
        db.RefreshTokens.Add(new RefreshToken
        {
            UserId = user.Id,
            TokenHash = Hash(raw),
            CreatedUtc = DateTimeOffset.UtcNow,
            ExpiresUtc = DateTimeOffset.UtcNow.Add(RefreshLifetime),
        });
        await db.SaveChangesAsync();
        return raw;
    }

    // چرخش: توکن قبلی باطل و توکن تازه صادر می‌شود؛ استفادهٔ دوباره از توکن باطل‌شده
    // همهٔ نشست‌های کاربر را می‌بندد (نشانهٔ دزدیده شدن توکن).
    public async Task<(AppUser? User, string? NewRaw)> RotateRefreshTokenAsync(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return (null, null);
        var hash = Hash(raw);
        var stored = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash);
        if (stored is null) return (null, null);
        // توکن منقضی‌شده حتی اگر باطل هم شده باشد، نشانهٔ دزدی نیست.
        if (stored.ExpiresUtc < DateTimeOffset.UtcNow) return (null, null);
        if (stored.RevokedUtc is not null)
        {
            // دو رفرش هم‌زمان (دو تب) توکن قبلی را دوبار می‌فرستند؛ در پنجرهٔ کوتاه
            // این چرخش هم‌زمان است، نه دزدی، و نباید همهٔ نشست‌ها بسته شوند.
            if (DateTimeOffset.UtcNow - stored.RevokedUtc.Value > TimeSpan.FromSeconds(10))
            {
                var all = await db.RefreshTokens
                    .Where(t => t.UserId == stored.UserId && t.RevokedUtc == null).ToListAsync();
                foreach (var t in all) t.RevokedUtc = DateTimeOffset.UtcNow;
                await db.SaveChangesAsync();
                return (null, null);
            }
        }
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == stored.UserId);
        if (user is null) return (null, null);
        if (stored.RevokedUtc is null)
        {
            // ابطال اتمیک: از دو رفرش هم‌زمان فقط یکی برنده می‌شود؛ بازنده مسیر
            // پنجرهٔ کوتاه بالا را می‌رود و نشست تازه‌ای از هیچ ساخته نمی‌شود.
            var now = DateTimeOffset.UtcNow;
            var won = await db.RefreshTokens
                .Where(t => t.TokenHash == hash && t.RevokedUtc == null)
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedUtc, now));
            if (won == 0) return (user, await CreateRefreshTokenAsync(user));
        }
        return (user, await CreateRefreshTokenAsync(user));
    }

    public async Task RevokeRefreshTokenAsync(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return;
        var hash = Hash(raw);
        var stored = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash);
        if (stored is not null && stored.RevokedUtc is null)
        {
            stored.RevokedUtc = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
        }
    }

    public async Task RevokeAllForUserAsync(string userId)
    {
        var all = await db.RefreshTokens
            .Where(t => t.UserId == userId && t.RevokedUtc == null).ToListAsync();
        foreach (var t in all) t.RevokedUtc = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync();
    }

    public static string Hash(string raw) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(raw))).ToLowerInvariant();

    private static string Base64Url(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
