using System.Text.Json;

namespace MiniCAD.Domain.Rules;

public static class ProjectRules
{
    public const int NameMaxLength = 200;

    public const int MaxBodyBytes = 32 * 1024 * 1024;

    public static string RequireName(string? name)
    {
        var trimmed = name?.Trim() ?? string.Empty;
        if (trimmed.Length == 0)
            throw new ProjectRuleException("Project name is required.");

        if (trimmed.Length > NameMaxLength)
            throw new ProjectRuleException($"Project name must be at most {NameMaxLength} characters.");

        return trimmed;
    }

    public static void RequireJsonBody(ReadOnlyMemory<byte> body)
    {
        if (body.Length > MaxBodyBytes)
            throw new ProjectRuleException($"Save body must be at most {MaxBodyBytes} bytes.");

        if (body.IsEmpty || IsWhitespace(body.Span))
            throw new ProjectRuleException("Save body is required.");

        try
        {
            using var document = JsonDocument.Parse(body);
        }
        catch (JsonException)
        {
            throw new ProjectRuleException("Save body must be JSON.");
        }
    }

    private static bool IsWhitespace(ReadOnlySpan<byte> body)
    {
        foreach (var value in body)
        {
            if (value is not 0x20 and not 0x09 and not 0x0A and not 0x0D)
                return false;
        }

        return true;
    }
}
