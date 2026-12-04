using System.Net.Mime;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TicketTracker.Api.Domain;

namespace TicketTracker.Api.Tickets;

/// <summary>
/// Ticket endpoints. Reading is public; creating, editing and deleting require a signed-in user.
/// </summary>
[ApiController]
[Route("api/tickets")]
[Produces(MediaTypeNames.Application.Json)]
public sealed class TicketsController(ITicketService tickets) : ControllerBase
{
    /// <summary>Lists tickets (newest first) with optional status/priority filters, title search and pagination.</summary>
    [HttpGet]
    [ProducesResponseType<PagedResponse<TicketResponse>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<PagedResponse<TicketResponse>>> List(
        [FromQuery] ListTicketsQuery query, CancellationToken cancellationToken)
    {
        // Enum filters arrive as strings so we can accept the exact API spelling ("in_progress")
        // and reject anything else (including numbers) with a clear 400.
        TicketStatus? status = null;
        if (query.Status is not null)
        {
            if (TicketEnumValues.TryParseStatus(query.Status, out var parsedStatus))
            {
                status = parsedStatus;
            }
            else
            {
                ModelState.AddModelError("status", $"Status must be one of: {string.Join(", ", TicketEnumValues.StatusValues)}.");
            }
        }

        TicketPriority? priority = null;
        if (query.Priority is not null)
        {
            if (TicketEnumValues.TryParsePriority(query.Priority, out var parsedPriority))
            {
                priority = parsedPriority;
            }
            else
            {
                ModelState.AddModelError("priority", $"Priority must be one of: {string.Join(", ", TicketEnumValues.PriorityValues)}.");
            }
        }

        if (!ModelState.IsValid)
        {
            return ValidationProblem(ModelState);
        }

        var filter = new TicketListFilter(status, priority, query.Search, query.Page, query.PageSize);
        return Ok(await tickets.ListAsync(filter, cancellationToken));
    }

    /// <summary>Number of tickets per status and per priority, aggregated by the database.</summary>
    [HttpGet("summary")]
    [ProducesResponseType<TicketSummaryResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<TicketSummaryResponse>> Summary(CancellationToken cancellationToken) =>
        Ok(await tickets.GetSummaryAsync(cancellationToken));

    /// <summary>Gets a single ticket.</summary>
    [HttpGet("{id:int}")]
    [ProducesResponseType<TicketResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<TicketResponse>> Get(int id, CancellationToken cancellationToken)
    {
        var ticket = await tickets.GetAsync(id, cancellationToken);
        if (ticket is null)
        {
            return TicketNotFound(id);
        }

        return Ok(ticket);
    }

    /// <summary>Creates a ticket.</summary>
    [HttpPost]
    [Authorize]
    [Consumes(MediaTypeNames.Application.Json)]
    [ProducesResponseType<TicketResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<TicketResponse>> Create(CreateTicketRequest request, CancellationToken cancellationToken)
    {
        var created = await tickets.CreateAsync(
            new NewTicket(request.Title, request.Description, request.Status, request.Priority),
            cancellationToken);

        return CreatedAtAction(nameof(Get), new { id = created.Id }, created);
    }

    /// <summary>Replaces a ticket's title, description, status and priority.</summary>
    /// <remarks>Send the <c>version</c> you last read. If someone else changed the ticket since, the API answers 409.</remarks>
    [HttpPut("{id:int}")]
    [Authorize]
    [Consumes(MediaTypeNames.Application.Json)]
    [ProducesResponseType<TicketResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<TicketResponse>> Update(
        int id, UpdateTicketRequest request, CancellationToken cancellationToken)
    {
        if (!RowVersionCodec.TryDecode(request.Version, out var version))
        {
            return InvalidVersion();
        }

        // Status and Priority are non-null here: [Required] already rejected the request otherwise.
        var update = new TicketUpdate(request.Title, request.Description, request.Status!.Value, request.Priority!.Value);
        var result = await tickets.UpdateAsync(id, update, version, cancellationToken);
        return ToActionResult(result, id);
    }

    /// <summary>Changes only the status of a ticket.</summary>
    [HttpPatch("{id:int}/status")]
    [Authorize]
    [Consumes(MediaTypeNames.Application.Json)]
    [ProducesResponseType<TicketResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<TicketResponse>> UpdateStatus(
        int id, UpdateTicketStatusRequest request, CancellationToken cancellationToken)
    {
        if (!RowVersionCodec.TryDecode(request.Version, out var version))
        {
            return InvalidVersion();
        }

        var result = await tickets.ChangeStatusAsync(id, request.Status!.Value, version, cancellationToken);
        return ToActionResult(result, id);
    }

    /// <summary>Deletes a ticket.</summary>
    [HttpDelete("{id:int}")]
    [Authorize]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(int id, CancellationToken cancellationToken)
    {
        if (await tickets.DeleteAsync(id, cancellationToken))
        {
            return NoContent();
        }

        return TicketNotFound(id);
    }

    private ActionResult<TicketResponse> ToActionResult(TicketUpdateResult result, int id) => result.Outcome switch
    {
        TicketUpdateOutcome.Updated => Ok(result.Ticket),
        TicketUpdateOutcome.NotFound => TicketNotFound(id),
        TicketUpdateOutcome.Conflict => Problem(
            statusCode: StatusCodes.Status409Conflict,
            title: "The ticket was changed by someone else.",
            detail: "Reload the ticket to see the latest version, then try again."),
        _ => throw new InvalidOperationException($"Unhandled outcome {result.Outcome}."),
    };

    private ObjectResult TicketNotFound(int id) => Problem(
        statusCode: StatusCodes.Status404NotFound,
        title: "Ticket not found.",
        detail: $"There is no ticket with id {id}.");

    private ActionResult InvalidVersion()
    {
        ModelState.AddModelError("version", "Version is not valid. Use the value returned by the API.");
        return ValidationProblem(ModelState);
    }
}
