using Microsoft.AspNetCore.Authorization;
using Microsoft.OpenApi.Models;
using Swashbuckle.AspNetCore.SwaggerGen;

namespace MiniCAD.Api.Composition;

public static class SwaggerExtensions
{
    public static IServiceCollection AddMiniCadSwagger(this IServiceCollection services)
    {
        services.AddSwaggerGen(options =>
        {
            options.SwaggerDoc("v1", new OpenApiInfo
            {
                Title = "WiselyCAD API",
                Version = "v1",
                Description = "Projects, immutable versions, and presigned object storage.",
            });
            options.AddSecurityDefinition("bearer", new OpenApiSecurityScheme
            {
                Name = "Authorization",
                Type = SecuritySchemeType.Http,
                Scheme = "bearer",
                BearerFormat = "JWT",
                In = ParameterLocation.Header,
                Description = "Local JWT. The sub claim is the external user id.",
            });
            options.AddSecurityRequirement(new OpenApiSecurityRequirement
            {
                {
                    new OpenApiSecurityScheme
                    {
                        Reference = new OpenApiReference
                        {
                            Type = ReferenceType.SecurityScheme,
                            Id = "bearer",
                        },
                    },
                    Array.Empty<string>()
                },
            });

            var xml = Path.Combine(AppContext.BaseDirectory, "MiniCAD.Api.xml");
            if (File.Exists(xml))
                options.IncludeXmlComments(xml);

            options.OperationFilter<SaveBodyOperationFilter>();
            options.OperationFilter<AnonymousOperationFilter>();
        });
        return services;
    }

    private sealed class SaveBodyOperationFilter : IOperationFilter
    {
        public void Apply(OpenApiOperation operation, OperationFilterContext context)
        {
            if (context.MethodInfo.Name != "Save")
                return;

            operation.RequestBody = new OpenApiRequestBody
            {
                Required = true,
                Description = "Raw JSON document stored as the next immutable version.",
                Content =
                {
                    ["application/json"] = new OpenApiMediaType
                    {
                        Schema = new OpenApiSchema
                        {
                            Type = "object",
                            AdditionalPropertiesAllowed = true,
                        },
                    },
                },
            };
        }
    }

    private sealed class AnonymousOperationFilter : IOperationFilter
    {
        public void Apply(OpenApiOperation operation, OperationFilterContext context)
        {
            var anonymous = context.MethodInfo.GetCustomAttributes(true).OfType<AllowAnonymousAttribute>().Any()
                || context.MethodInfo.DeclaringType?.GetCustomAttributes(true).OfType<AllowAnonymousAttribute>().Any() == true;
            if (!anonymous)
                return;

            operation.Security = new List<OpenApiSecurityRequirement>();
        }
    }
}
