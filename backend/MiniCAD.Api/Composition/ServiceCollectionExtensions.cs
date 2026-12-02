using MiniCAD.Api.Auth;
using MiniCAD.Infrastructure;

namespace MiniCAD.Api.Composition;

public static class ServiceCollectionExtensions
{
    public static IServiceCollection AddMiniCad(this IServiceCollection services, IConfiguration configuration, string contentRoot)
    {
        services.AddProblemDetails();
        services.AddMiniCadInfrastructure(configuration, contentRoot);
        services.AddMiniCadAuth(configuration);
        services.AddScoped<CurrentUser>();
        services.AddHostedService<DatabaseMigrationHostedService>();
        services.AddControllers(options =>
        {
            options.Filters.Add(new ProjectRuleExceptionFilter());
        });
        services.AddEndpointsApiExplorer();
        services.AddMiniCadSwagger();
        return services;
    }
}
