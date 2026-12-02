using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MiniCAD.Domain.Rules;
using MiniCAD.Domain.Storage;

namespace MiniCAD.Api.Controllers;

[AllowAnonymous]
[Route("/api/storage")]
public sealed class StorageController : MiniCadController
{
    private readonly IObjectStorage _storage;
    private readonly ILogger<StorageController> _logger;

    public StorageController(IObjectStorage storage, ILogger<StorageController> logger)
    {
        _storage = storage;
        _logger = logger;
    }

    /// <summary>Downloads an object with a presigned HMAC signature.</summary>
    [HttpGet("{**key}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Get(string key, [FromQuery] long? expires, [FromQuery] string? signature, CancellationToken cancellationToken)
    {
        if (!Authorized("GET", key, expires, signature))
            return UnauthorizedProblem("The storage signature is missing, expired, or invalid.");

        if (!ObjectKeys.IsSafe(key))
            return Problem(title: "Object key is invalid.", statusCode: StatusCodes.Status400BadRequest);

        try
        {
            var bytes = await _storage.ReadAsync(key, cancellationToken);
            return File(bytes, "application/octet-stream");
        }
        catch (ObjectNotFoundException)
        {
            return Problem(title: "Object not found.", statusCode: StatusCodes.Status404NotFound);
        }
    }

    /// <summary>Uploads an object with a presigned HMAC signature.</summary>
    [HttpPut("{**key}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Put(string key, [FromQuery] long? expires, [FromQuery] string? signature, CancellationToken cancellationToken)
    {
        if (!Authorized("PUT", key, expires, signature))
            return UnauthorizedProblem("The storage signature is missing, expired, or invalid.");

        if (!ObjectKeys.IsSafe(key))
            return Problem(title: "Object key is invalid.", statusCode: StatusCodes.Status400BadRequest);

        var body = await ReadBodyAsync(Request, cancellationToken);
        await _storage.WriteAsync(key, body, cancellationToken);
        return NoContent();
    }

    private static async Task<byte[]> ReadBodyAsync(HttpRequest request, CancellationToken cancellationToken)
    {
        if (request.ContentLength is long declared && declared > ProjectRules.MaxBodyBytes)
            throw new ProjectRuleException($"Upload must be at most {ProjectRules.MaxBodyBytes} bytes.");

        using var buffer = new MemoryStream();
        var chunk = new byte[81920];
        while (true)
        {
            var read = await request.Body.ReadAsync(chunk, cancellationToken);
            if (read == 0)
                break;
            if (buffer.Length + read > ProjectRules.MaxBodyBytes)
                throw new ProjectRuleException($"Upload must be at most {ProjectRules.MaxBodyBytes} bytes.");
            buffer.Write(chunk, 0, read);
        }

        return buffer.ToArray();
    }

    private bool Authorized(string method, string key, long? expires, string? signature)
    {
        if (expires is null || !_storage.Verify(method, key, expires.Value, signature))
        {
            _logger.LogWarning("Rejected storage {Method} for {ObjectKey}", method, key);
            return false;
        }

        return true;
    }
}
