using System.Security.Cryptography;
using System.Text;

namespace MiniCAD.Infrastructure.Storage;

public sealed class HmacRequestSigner
{
    private readonly byte[] _key;

    public HmacRequestSigner(string key)
    {
        if (string.IsNullOrWhiteSpace(key) || key.Length < 32)
            throw new InvalidOperationException("The signing key must be at least 32 characters.");

        _key = Encoding.UTF8.GetBytes(key);
    }

    public string Sign(string method, string objectKey, long expiresUnixSeconds)
    {
        var payload = Encoding.UTF8.GetBytes($"{method.ToUpperInvariant()}\n{objectKey}\n{expiresUnixSeconds}");
        var hash = HMACSHA256.HashData(_key, payload);
        return Convert.ToHexString(hash).ToLowerInvariant();
    }
}
