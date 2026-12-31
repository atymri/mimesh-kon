#if DEBUG
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace MimeshKon.Api.Auth;

// فقط برای ابزار dotnet-ef هنگام ساخت مهاجرت؛ برنامهٔ واقعی از Program بالا می‌آید.
public sealed class AppDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite("Data Source=mimesh-design.db")
            .Options;
        return new AppDbContext(options);
    }
}
#endif
