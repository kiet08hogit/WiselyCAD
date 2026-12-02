namespace MiniCAD.Domain.Rules;

public sealed class ProjectRuleException : Exception
{
    public ProjectRuleException(string message)
        : base(message)
    {
    }
}
