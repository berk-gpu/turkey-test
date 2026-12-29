using Xunit;

public class PriceTests
{
    [Fact]
    public void ParsesPrice() => Assert.Equal(1.5, double.Parse("1.5")); // Bug: no CultureInfo.InvariantCulture

    [Fact]
    public void BuildsKey() => Assert.Equal("TITLE", "title".ToUpper()); // Bug: should be ToUpperInvariant()

    [Fact]
    public void Adds() => Assert.Equal(2, 1 + 1);
}
