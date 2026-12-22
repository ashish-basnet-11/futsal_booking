namespace Futsal.Api.Data;

public enum UserRole { Player, Owner }
public enum BookingStatus { Held, Confirmed, Cancelled, Expired }
public enum PaymentGateway { Khalti, Esewa }
public enum PaymentStatus { Initiated, Completed, Failed, Refunded }

public class User
{
    public Guid Id { get; set; }
    public required string Name { get; set; }
    public required string Email { get; set; }
    public string PasswordHash { get; set; } = ""; // Empty means nobody can log in to this account.
    public string? Phone { get; set; }
    public UserRole Role { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public class Session
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public required string TokenHash { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
}

public class Venue
{
    public Guid Id { get; set; }
    public Guid OwnerId { get; set; }
    public User Owner { get; set; } = null!;
    public required string Name { get; set; }
    public required string Address { get; set; }

    // Nepal local time. A venue opens and closes on the same day.
    public TimeOnly OpensAt { get; set; }
    public TimeOnly ClosesAt { get; set; }

    public List<Court> Courts { get; set; } = [];
}

public class Court
{
    public Guid Id { get; set; }
    public Guid VenueId { get; set; }
    public Venue Venue { get; set; } = null!;
    public required string Name { get; set; }

    // Money is stored as whole paisa (Rs 1 = 100 paisa) to avoid rounding errors.
    public int BasePricePaisa { get; set; }

    public List<PricingRule> PricingRules { get; set; } = [];
}

/// <summary>Overrides a court's base price for slots starting in [StartsAt, EndsAt).</summary>
public class PricingRule
{
    public Guid Id { get; set; }
    public Guid CourtId { get; set; }
    public DayOfWeek? Day { get; set; } // null = every day
    public TimeOnly StartsAt { get; set; }
    public TimeOnly EndsAt { get; set; }
    public int PricePaisa { get; set; }
}

public class Booking
{
    public Guid Id { get; set; }
    public Guid CourtId { get; set; }
    public Court Court { get; set; } = null!;
    public Guid PlayerId { get; set; }
    public User Player { get; set; } = null!;
    public DateTimeOffset StartsAt { get; set; }
    public DateTimeOffset EndsAt { get; set; }
    public BookingStatus Status { get; set; }
    public DateTimeOffset? HoldExpiresAt { get; set; }

    // Copied at booking time, so later price changes don't affect existing bookings.
    public int PricePaisa { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public class Payment
{
    public Guid Id { get; set; }
    public Guid BookingId { get; set; }
    public Booking Booking { get; set; } = null!;
    public PaymentGateway Gateway { get; set; }
    public PaymentStatus Status { get; set; }
    public int AmountPaisa { get; set; }
    public string? GatewayTransactionId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
