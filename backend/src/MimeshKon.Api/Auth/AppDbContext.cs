using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace MimeshKon.Api.Auth;

// کاربر بازی روی Microsoft Identity؛ رمز فقط به‌صورت هش خود Identity ذخیره می‌شود.
public sealed class AppUser : IdentityUser
{
    public string DisplayName { get; set; } = "";
    // none | meme | upload
    public string AvatarKind { get; set; } = "none";
    public string? AvatarMeme { get; set; }
    // عکس آپلودی داخل دیتابیس است تا روی هاست رایگان به فایل و پوشهٔ جدا وابسته نباشیم.
    public byte[]? AvatarData { get; set; }
    public string? AvatarContentType { get; set; }
    public DateTimeOffset AvatarUpdatedUtc { get; set; }

    public string? AvatarUrl => AvatarKind switch
    {
        "meme" when AvatarMeme is not null => $"/assets/profile/{AvatarMeme}.jpg",
        "upload" => $"/api/users/{Id}/avatar?v={AvatarUpdatedUtc.ToUnixTimeSeconds()}",
        _ => null,
    };
}

// رفرش‌توکن فقط به‌صورت هش SHA-256 ذخیره می‌شود و هر بار چرخش می‌کند.
public sealed class RefreshToken
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string UserId { get; set; }
    public required string TokenHash { get; set; }
    public DateTimeOffset CreatedUtc { get; set; }
    public DateTimeOffset ExpiresUtc { get; set; }
    public DateTimeOffset? RevokedUtc { get; set; }
}

public sealed class AppDbContext(DbContextOptions<AppDbContext> options)
    : IdentityDbContext<AppUser>(options)
{
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.Entity<AppUser>(e =>
        {
            e.Property(u => u.DisplayName).HasMaxLength(30);
            e.Property(u => u.AvatarKind).HasMaxLength(10);
            e.Property(u => u.AvatarMeme).HasMaxLength(80);
            e.Property(u => u.AvatarContentType).HasMaxLength(40);
        });
        builder.Entity<RefreshToken>(e =>
        {
            e.HasKey(t => t.Id);
            e.Property(t => t.TokenHash).HasMaxLength(64);
            e.HasIndex(t => t.TokenHash).IsUnique();
            e.HasIndex(t => t.UserId);
            e.HasOne<AppUser>().WithMany().HasForeignKey(t => t.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
