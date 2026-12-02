namespace MiniCAD.Domain.Storage;

public static class ObjectKeys
{
    public static string Create(Guid projectId)
    {
        return $"projects/{projectId:D}/{Guid.NewGuid():D}";
    }

    public static bool IsSafe(string? key)
    {
        if (string.IsNullOrWhiteSpace(key) || key.Contains('\0') || key.Contains('\\'))
            return false;

        if (key.StartsWith('/') || key.EndsWith('/'))
            return false;

        var segments = key.Split('/');
        if (segments.Length == 0)
            return false;

        foreach (var segment in segments)
        {
            if (segment.Length == 0 || segment is "." or "..")
                return false;
            if (segment.IndexOf(':') >= 0)
                return false;
        }

        return true;
    }
}
