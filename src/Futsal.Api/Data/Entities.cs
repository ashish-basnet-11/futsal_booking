namespace Futsal.Api.Data;

public enum UserRole { Player, Owner }

/// <summary>Only approved venues can be seen and booked. Suspended ones keep the bookings they already have.</summary>
public enum VenueStatus { Pending, Approved, Rejected, Suspended }
/// <summary>Blocked hours were taken by the owner, for a phone booking or because the court is closed.</summary>
public enum BookingStatus { Held, Confirmed, Cancelled, Expired, Blocked, Declined }
public enum PaymentGateway { Khalti, Esewa }
/// <summary>RefundDue means the money arrived, but the hour couldn't be kept for the player.</summary>
public enum PaymentStatus { Initiated, Completed, Failed, RefundDue, Refunded }

public class User
{
    public Guid Id { get; set; }
    public required string Name { get; set; }
    public required string Email { get; set; }
    public string PasswordHash { get; set; } = ""; // Empty means nobody can log in to this account.
    public string? Phone { get; set; }
    public UserRole Role { get; set; }

    // Decides which futsals go live. Only given on the server, with the make-admin command.
    public bool IsAdmin { get; set; }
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

    // Where the map pin goes. Both are null until the owner places one.
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }

    /// <summary>For the people who review venues. Players never see it.</summary>
    public string? ContactPhone { get; set; }

    public VenueStatus Status { get; set; }
    public string? StatusReason { get; set; } // Shown to the owner when rejected or suspended.
    public DateTimeOffset SubmittedAt { get; set; } // When it last started waiting for a review.

    // Goes up with every change, so nobody can approve details that changed while they were looking.
    public int Revision { get; set; }

    // Nepal local time. A venue opens and closes on the same day.
    public TimeOnly OpensAt { get; set; }
    public TimeOnly ClosesAt { get; set; }

    public List<Court> Courts { get; set; } = [];
    public List<VenuePhoto> Photos { get; set; } = [];
}

/// <summary>The files are in the photo store, named after the id. The photo with the lowest position is the cover.</summary>
public class VenuePhoto
{
    public Guid Id { get; set; }
    public Guid VenueId { get; set; }
    public Venue Venue { get; set; } = null!;
    public int Position { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>One decision about a venue, with a copy of what was decided on. Never edited or deleted.</summary>
public class VenueReview
{
    public Guid Id { get; set; }
    public Guid VenueId { get; set; }
    public Venue Venue { get; set; } = null!;
    public Guid ReviewerId { get; set; }
    public User Reviewer { get; set; } = null!;
    public VenueStatus Decision { get; set; }
    public string? Reason { get; set; } // Shown to the owner.
    public string? Note { get; set; }   // Only for admins, for example how the futsal was checked.
    public DateTimeOffset CreatedAt { get; set; }

    public required string Name { get; set; }
    public required string Address { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }

    public static VenueReview Of(Venue venue, Guid reviewerId, VenueStatus decision, string? reason, string? note, DateTimeOffset now) => new()
    {
        VenueId = venue.Id, ReviewerId = reviewerId, Decision = decision, Reason = reason, Note = note, CreatedAt = now,
        Name = venue.Name, Address = venue.Address, Latitude = venue.Latitude, Longitude = venue.Longitude,
    };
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
    public Guid? PlayerId { get; set; } // Only empty for blocked hours.
    public User? Player { get; set; }
    public string? Note { get; set; } // The owner's own words about a blocked hour. Players never see it.
    public DateTimeOffset StartsAt { get; set; }
    public DateTimeOffset EndsAt { get; set; }
    public BookingStatus Status { get; set; }
    public DateTimeOffset? HoldExpiresAt { get; set; }

    // While held, the player asked for this and the owner has to accept. Once confirmed, they pay when they arrive.
    public bool PayAtVenue { get; set; }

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
    public string? GatewayReference { get; set; } // The gateway's name for it before it's paid. Only Khalti has one.
    public string? GatewayTransactionId { get; set; } // Only once it's paid.
    public DateTimeOffset CreatedAt { get; set; }
}
