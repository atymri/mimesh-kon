using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using MimeshKon.Api.Auth;
using Xunit;

namespace MimeshKon.Tests;

// مهاجرت نسخه‌دار SQLite: دیتابیس تازه، دیتابیس موجودِ EnsureCreated و
// اسکیمای قدیمیِ ناقص، هر سه بدون از دست رفتن حساب‌ها بالا می‌آیند.
public class DatabaseMigrationTests
{
    private static string TempDb() =>
        Path.Combine(Path.GetTempPath(), $"mimesh-test-{Guid.NewGuid():N}.db");

    private static AppDbContext Context(string path) => new(
        new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite($"Data Source={path}")
            .Options);

    private static void Cleanup(string path)
    {
        SqliteConnection.ClearAllPools();
        foreach (var suffix in new[] { "", "-wal", "-shm" })
            if (File.Exists(path + suffix)) File.Delete(path + suffix);
    }

    [Fact]
    public void FreshDatabase_MigratesAndRecordsHistory()
    {
        var path = TempDb();
        try
        {
            using var db = Context(path);
            DatabaseMigrator.Migrate(db);
            Assert.Contains(db.Database.GetAppliedMigrations(),
                m => m.EndsWith("InitialCreate"));
            Assert.Empty(db.Users);
            // اجرای دوباره هم بی‌خطاست.
            DatabaseMigrator.Migrate(db);
        }
        finally { Cleanup(path); }
    }

    [Fact]
    public void ExistingEnsureCreatedDatabase_KeepsAccounts()
    {
        var path = TempDb();
        try
        {
            using (var old = Context(path))
            {
                old.Database.EnsureCreated();
                old.Users.Add(new AppUser
                {
                    Id = "user-1",
                    UserName = "amir",
                    NormalizedUserName = "AMIR",
                    DisplayName = "امیرمهدی",
                    PasswordHash = "hash",
                });
                old.SaveChanges();
            }

            using var db = Context(path);
            DatabaseMigrator.Migrate(db);
            var user = Assert.Single(db.Users);
            Assert.Equal("امیرمهدی", user.DisplayName);
            Assert.Equal("hash", user.PasswordHash);
            Assert.Contains(db.Database.GetAppliedMigrations(),
                m => m.EndsWith("InitialCreate"));
        }
        finally { Cleanup(path); }
    }

    [Fact]
    public void OldSchemaMissingColumns_IsUpgradedAndKeepsAccounts()
    {
        var path = TempDb();
        try
        {
            using (var connection = new SqliteConnection($"Data Source={path}"))
            {
                connection.Open();
                using var cmd = connection.CreateCommand();
                cmd.CommandText = """
                    CREATE TABLE "AspNetUsers" (
                        "Id" TEXT NOT NULL CONSTRAINT "PK_AspNetUsers" PRIMARY KEY,
                        "UserName" TEXT NULL,
                        "NormalizedUserName" TEXT NULL,
                        "PasswordHash" TEXT NULL
                    );
                    INSERT INTO "AspNetUsers" ("Id", "UserName", "NormalizedUserName", "PasswordHash")
                    VALUES ('user-old', 'sara', 'SARA', 'old-hash');
                    """;
                cmd.ExecuteNonQuery();
            }

            using var db = Context(path);
            DatabaseMigrator.Migrate(db);
            var user = Assert.Single(db.Users);
            Assert.Equal("sara", user.UserName);
            Assert.Equal("old-hash", user.PasswordHash);
            Assert.Equal("", user.DisplayName);
            Assert.Equal("none", user.AvatarKind);
            Assert.Contains(db.Database.GetAppliedMigrations(),
                m => m.EndsWith("InitialCreate"));
            // جدول‌های دیگر Identity و رفرش‌توکن هم ساخته شده‌اند.
            Assert.Empty(db.RefreshTokens);
        }
        finally { Cleanup(path); }
    }
}
