namespace Futsal.Api.Photos;

/// <summary>Where photo files are kept. Replace this to move them to online storage.</summary>
public interface IPhotoStore
{
    Task SaveAsync(string name, byte[] content, CancellationToken ct);
    /// <summary>Null if there is no such file.</summary>
    Stream? Open(string name);
    /// <summary>Does nothing if there is no such file.</summary>
    void Delete(string name);
}

/// <summary>Keeps photos in a folder on this computer. Hosts that wipe the disk on restart need another store.</summary>
public class FolderPhotoStore : IPhotoStore
{
    private readonly string _folder;

    public FolderPhotoStore(IConfiguration config, IHostEnvironment env)
    {
        var folder = config["Photos:Folder"] ?? throw new InvalidOperationException("Set Photos:Folder to where photos should be kept.");
        _folder = Path.GetFullPath(folder, env.ContentRootPath);
        Directory.CreateDirectory(_folder);
    }

    public Task SaveAsync(string name, byte[] content, CancellationToken ct) => File.WriteAllBytesAsync(PathOf(name), content, ct);

    public Stream? Open(string name)
    {
        try
        {
            return File.OpenRead(PathOf(name));
        }
        catch (FileNotFoundException)
        {
            return null;
        }
    }

    public void Delete(string name) => File.Delete(PathOf(name));

    private string PathOf(string name) => Path.Combine(_folder, name);
}
