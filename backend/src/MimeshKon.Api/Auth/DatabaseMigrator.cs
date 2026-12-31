using System.Data;
using Microsoft.EntityFrameworkCore;

namespace MimeshKon.Api.Auth;

// اجرای مهاجرت‌های نسخه‌دار EF Core روی SQLite.
// دیتابیس موجود (ساخته‌شده با EnsureCreated) حساب‌های واقعی دارد: ستون‌های
// جاافتادهٔ اسکیمای قدیمی اول اضافه می‌شوند، بعد مهاجرت اولیه به‌صورت
// idempotent اجرا و در تاریخچه ثبت می‌شود؛ هیچ داده‌ای پاک نمی‌شود.
public static class DatabaseMigrator
{
    // ستون‌هایی که اگر در دیتابیس قدیمی نباشند باید با مقدار پیش‌فرض اضافه شوند.
    private static readonly Dictionary<string, (string Name, string Definition)[]> Columns = new()
    {
        ["AspNetUsers"] =
        [
            ("DisplayName", "TEXT NOT NULL DEFAULT ''"),
            ("AvatarKind", "TEXT NOT NULL DEFAULT 'none'"),
            ("AvatarMeme", "TEXT NULL"),
            ("AvatarData", "BLOB NULL"),
            ("AvatarContentType", "TEXT NULL"),
            ("AvatarUpdatedUtc", "TEXT NOT NULL DEFAULT '0001-01-01 00:00:00+00:00'"),
            ("UserName", "TEXT NULL"),
            ("NormalizedUserName", "TEXT NULL"),
            ("Email", "TEXT NULL"),
            ("NormalizedEmail", "TEXT NULL"),
            ("EmailConfirmed", "INTEGER NOT NULL DEFAULT 0"),
            ("PasswordHash", "TEXT NULL"),
            ("SecurityStamp", "TEXT NULL"),
            ("ConcurrencyStamp", "TEXT NULL"),
            ("PhoneNumber", "TEXT NULL"),
            ("PhoneNumberConfirmed", "INTEGER NOT NULL DEFAULT 0"),
            ("TwoFactorEnabled", "INTEGER NOT NULL DEFAULT 0"),
            ("LockoutEnd", "TEXT NULL"),
            ("LockoutEnabled", "INTEGER NOT NULL DEFAULT 0"),
            ("AccessFailedCount", "INTEGER NOT NULL DEFAULT 0"),
        ],
        ["RefreshTokens"] =
        [
            ("UserId", "TEXT NOT NULL DEFAULT ''"),
            ("TokenHash", "TEXT NOT NULL DEFAULT ''"),
            ("CreatedUtc", "TEXT NOT NULL DEFAULT '0001-01-01 00:00:00+00:00'"),
            ("ExpiresUtc", "TEXT NOT NULL DEFAULT '0001-01-01 00:00:00+00:00'"),
            ("RevokedUtc", "TEXT NULL"),
        ],
    };

    public static void Migrate(AppDbContext db)
    {
        AddMissingColumns(db);
        db.Database.Migrate();
    }

    private static void AddMissingColumns(AppDbContext db)
    {
        var connection = db.Database.GetDbConnection();
        var openedHere = connection.State != ConnectionState.Open;
        if (openedHere) connection.Open();
        try
        {
            foreach (var (table, columns) in Columns)
            {
                var existing = ExistingColumns(connection, table);
                if (existing.Count == 0) continue; // جدول نیست؛ مهاجرت خودش می‌سازدش
                foreach (var (name, definition) in columns)
                {
                    if (existing.Contains(name)) continue;
                    using var alter = connection.CreateCommand();
                    alter.CommandText =
                        $"ALTER TABLE \"{table}\" ADD COLUMN \"{name}\" {definition};";
                    alter.ExecuteNonQuery();
                }
            }
        }
        finally
        {
            if (openedHere) connection.Close();
        }
    }

    private static HashSet<string> ExistingColumns(
        System.Data.Common.DbConnection connection, string table)
    {
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        using var pragma = connection.CreateCommand();
        pragma.CommandText = $"PRAGMA table_info(\"{table}\");";
        using var reader = pragma.ExecuteReader();
        while (reader.Read())
            names.Add(reader.GetString(1));
        return names;
    }
}
