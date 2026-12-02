using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using MiniCAD.Application.Projects;
using MiniCAD.Domain.Repositories;
using MiniCAD.Domain.Storage;
using MiniCAD.Infrastructure.Auth;
using MiniCAD.Infrastructure.Persistence;
using MiniCAD.Infrastructure.Storage;

namespace MiniCAD.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddMiniCadInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration,
        string contentRoot)
    {
        var connectionString = configuration.GetConnectionString("Default");
        if (string.IsNullOrWhiteSpace(connectionString))
            throw new InvalidOperationException("ConnectionStrings:Default is required.");

        services.Configure<AuthOptions>(configuration.GetSection(AuthOptions.SectionName));
        services.Configure<StorageOptions>(configuration.GetSection(StorageOptions.SectionName));
        services.PostConfigure<StorageOptions>(options =>
        {
            if (string.IsNullOrWhiteSpace(options.Root))
                options.Root = "data/objects";
            if (!Path.IsPathRooted(options.Root))
                options.Root = Path.GetFullPath(Path.Combine(contentRoot, options.Root));
        });

        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<VersionImmutabilityInterceptor>();
        services.AddDbContext<AppDbContext>((provider, options) =>
        {
            options.UseNpgsql(connectionString);
            options.AddInterceptors(provider.GetRequiredService<VersionImmutabilityInterceptor>());
        });

        services.AddScoped<IUserRepository, UserRepository>();
        services.AddScoped<IProjectRepository, ProjectRepository>();
        services.AddScoped<IProjectVersionRepository, ProjectVersionRepository>();
        services.AddScoped<IProjectUseCases, ProjectUseCases>();
        var provider = configuration[$"{StorageOptions.SectionName}:Provider"];
        if (string.Equals(provider, "S3", StringComparison.OrdinalIgnoreCase))
            services.AddSingleton<IObjectStorage, S3ObjectStorage>();
        else
            services.AddSingleton<IObjectStorage, LocalDiskObjectStorage>();
        return services;
    }
}
