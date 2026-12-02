using System.Security.Cryptography;

namespace MiniCAD.Domain.Storage;

public static class Checksums
{
    public static string Sha256Hex(ReadOnlySpan<byte> content)
    {
        Span<byte> hash = stackalloc byte[32];
        SHA256.HashData(content, hash);
        return Convert.ToHexString(hash).ToLowerInvariant();
    }
}
