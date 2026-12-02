using Microsoft.AspNetCore.Mvc;
using MiniCAD.Domain.Repositories;

namespace MiniCAD.Api.Auth;

public sealed class EnsureUserMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<EnsureUserMiddleware> _logger;

    public EnsureUserMiddleware(RequestDelegate next, ILogger<EnsureUserMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context, IUserRepository users, CurrentUser currentUser)
    {
        if (context.User.Identity?.IsAuthenticated == true)
        {
            var externalId = context.User.FindFirst("sub")?.Value;
            if (string.IsNullOrWhiteSpace(externalId) || externalId.Length > 200)
            {
                _logger.LogWarning("Rejected token without a usable sub claim");
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                await context.Response.WriteAsJsonAsync(new ProblemDetails
                {
                    Status = StatusCodes.Status401Unauthorized,
                    Title = "Unauthorized",
                    Detail = "The token is missing a subject.",
                }, context.RequestAborted);
                return;
            }

            var user = await users.GetOrCreateAsync(externalId, context.RequestAborted);
            currentUser.User = user;
            using (_logger.BeginScope(new Dictionary<string, object>
            {
                ["UserId"] = user.Id,
                ["ExternalId"] = externalId,
            }))
            {
                await _next(context);
            }

            return;
        }

        await _next(context);
    }
}
