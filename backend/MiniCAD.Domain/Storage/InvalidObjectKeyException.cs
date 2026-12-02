namespace MiniCAD.Domain.Storage;

public sealed class InvalidObjectKeyException : Exception
{
    public InvalidObjectKeyException(string key)
        : base("Object key is invalid.")
    {
        Key = key;
    }

    public string Key { get; }
}
