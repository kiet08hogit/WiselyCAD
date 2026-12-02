namespace MiniCAD.Domain.Storage;

public sealed class ObjectNotFoundException : Exception
{
    public ObjectNotFoundException(string key)
        : base("Object was not found.")
    {
        Key = key;
    }

    public string Key { get; }
}
