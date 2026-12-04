# Part 2: Code review

This review is written the way I would leave it on a colleague's pull request. For each sample it gives
the problems ranked by severity, why each one matters, and how to fix it. Sample 1 ends with a full
rewrite; Sample 2 ends with the rewritten query and the indexes I would consider.

**Severity scale**

| Level | Meaning |
|---|---|
| 🔴 **Critical** | Exploitable now, or able to take down or compromise the system. Blocks the merge. |
| 🟠 **High** | Will cause wrong data, outages or serious slowness in normal use. Blocks the merge. |
| 🟡 **Medium** | A real bug or risk under some conditions, or a significant maintainability cost. Fix before release. |
| 🔵 **Low** | Code quality, conventions, small inefficiencies. Fix while you're in there. |

---

## Sample 1: `OrdersController` (C#, ASP.NET Core)

### Summary

This endpoint is open to **SQL injection while connected as `sa` to production**, which amounts to a full
database-server takeover for anyone who can reach the API. On top of that, `Create` reports success even
when the save fails, and `Search` blocks threads and opens a new socket for every row. I'd ask for the
rewrite at the end of this section rather than incremental fixes.

### Findings (most severe first)

| # | Severity | Problem | Where |
|---|---|---|---|
| 1 | 🔴 Critical | SQL injection | `"... WHERE CustomerName = '" + customer + "'"` |
| 2 | 🔴 Critical | Production `sa` credentials hard-coded in source | `new SqlConnection("Server=prod-sql01;...User Id=sa;Password=...")` |
| 3 | 🔴 Critical | No authentication/authorization on order data | whole controller |
| 4 | 🟠 High | `Create` swallows every exception and returns 200 OK | `catch (Exception) { return Ok(); }` |
| 5 | 🟠 High | Over-posting: the client can set any `Order` field (price tampering) | `Create(Order order)` |
| 6 | 🟠 High | Sync-over-async `.Result` blocks request threads | `GetStringAsync(...).Result` |
| 7 | 🟠 High | `new HttpClient()` per row, N+1 remote calls, no timeout or resilience | inside the `while` loop |
| 8 | 🟠 High | Connection, command and reader are never disposed | `conn`, `cmd`, `reader` |
| 9 | 🟡 Medium | `DbContext` created with `new`: not disposed, not configured, not testable | `_db = new ShopDbContext()` |
| 10 | 🟡 Medium | Unbounded result set (no paging), multiplied by one HTTP call per row | `Search` |
| 11 | 🟡 Medium | Culture-dependent `decimal.Parse` and no validation of the tax response | `decimal.Parse(rate)` |
| 12 | 🟡 Medium | Possible logic bug: a *rate* is stored as the *tax amount* | `order.Tax = decimal.Parse(rate)` |
| 13 | 🟡 Medium | Hard casts crash on `NULL` or on a column type change | `(int)reader["Id"]`, `(decimal)reader["Total"]` |
| 14 | 🟡 Medium | Entities used as the API contract (in and out) | `List<Order>`, `Create(Order order)` |
| 15 | 🟡 Medium | Searching by name instead of customer ID mixes up customers who share a name | `CustomerName = ...` |
| 16 | 🔵 Low | `SELECT *` while only `Id` and `Total` are used | SQL text |
| 17 | 🔵 Low | Two data-access stacks (raw ADO.NET and EF Core) in one controller | class |
| 18 | 🔵 Low | No input validation, no `CancellationToken`, wrong success codes, no logging | both actions |

### Details

**1. SQL injection (🔴 Critical).** User input is concatenated into the SQL text. A request such as
`/api/orders/search?customer=' OR 1=1 --` returns every order in the database. A request with
`'; DROP TABLE Orders; --` deletes the table. Because the connection runs as `sa` (finding 2), an attacker
can also read every other database, create logins, or (if `xp_cmdshell` is enabled) run operating-system
commands on the database server.
*Fix:* never build SQL from strings. Use EF Core LINQ, which is always parameterised, or a `SqlParameter`
if raw SQL is truly needed.

**2. Hard-coded production `sa` credentials (🔴 Critical).**
- The password is now in source control, in every clone, in CI logs and in the compiled DLL. Treat it as
  leaked: **rotate it now** and scrub it from git history.
- `sa` is the server's sysadmin, so any bug in this API (such as finding 1) becomes a total compromise.
- Hard-coding `prod-sql01` also means every developer machine and test run talks to production.

*Fix:* read the connection string from configuration. Store the secret in user-secrets locally and in
Key Vault or App Service settings in the cloud. Better still, use a managed identity (no password at all),
and connect as a dedicated login that has only the permissions this API needs.

**3. No authorization (🔴 Critical).** Nothing stops an anonymous caller from listing any customer's orders,
which is personal and financial data, or from creating orders. That is a data-protection breach (GDPR)
waiting to happen.
*Fix:* add `[Authorize]` with a policy (for example, staff with an "orders:read" permission). If customers
call this endpoint themselves, only return orders that belong to the signed-in customer.

**4. Exceptions swallowed in `Create` (🟠 High).** If `SaveChanges` fails (database down, constraint
violated, timeout), the client still receives `200 OK` and believes the order exists. The order is
silently lost, nothing is logged, and the outage goes unnoticed. The happy path also returns a bare
`200 OK` with no body.
*Fix:* remove the blanket `catch`. A global exception handler turns unexpected errors into a 500
`ProblemDetails` response and logs them. Handle the expected failures explicitly (validation → 400,
duplicate → 409). On success, return `201 Created` with a `Location` header and the created resource.

**5. Over-posting / mass assignment (🟠 High).** Binding the EF entity directly lets the caller set
**every** property: `Id`, `Total`, `Tax`, status, customer, audit fields. A client can post `"total": 0.01`.
*Fix:* accept a request DTO that contains only what a client may provide (customer ID, order lines).
Compute totals and tax on the server, and validate the DTO with data annotations or FluentValidation.

**6. Sync-over-async `.Result` (🟠 High).** Each `.Result` blocks a thread-pool thread while waiting on
the network. Under load the thread pool starves, and every request slows down or times out, including
unrelated ones. Errors also arrive wrapped in an `AggregateException`.
*Fix:* make the action `async` and `await` all the way down.

**7. `new HttpClient()` per row; N+1 remote calls (🟠 High).**
- Creating and dropping `HttpClient` instances leaves sockets in `TIME_WAIT`. Under load this causes
  **socket exhaustion** (`SocketException`), and DNS changes are never picked up.
- The calls run one after another, once per order, so 200 orders means 200 sequential round trips.
- The default 100-second timeout lets one slow tax service hang the request.
- If one call fails, the whole search fails.

*Fix:* register a typed client with `IHttpClientFactory`, with a short timeout and a resilience pipeline
(retry with back-off, circuit breaker). Fetch taxes in a batch if the tax API supports it; otherwise use
bounded parallelism. Better still, compute tax once when the order is created and store it, because
tax should not change when someone views an order.

**8. Undisposed ADO.NET objects (🟠 High).** `SqlConnection`, `SqlCommand` and `SqlDataReader` are never
disposed, and an exception skips any cleanup entirely. Connections are not returned to the pool, which
quickly leads to *"Timeout expired… max pool size was reached"* and a site-wide outage.
*Fix:* `await using` for each one, or let EF Core manage connections.

**9. `new ShopDbContext()` (🟡 Medium).** The context is never disposed, which leaks connections. Its
connection string must be hard-coded somewhere (likely `OnConfiguring`), and the controller can't be
unit-tested.
*Fix:* register it with `AddDbContext` and inject it through the constructor.

**10. Unbounded results (🟡 Medium).** A common name can match thousands of orders, which means thousands
of rows and thousands of HTTP calls. That is easy to trigger by accident or on purpose (denial of service).
*Fix:* paginate with `page` and `pageSize` and enforce a maximum page size.

**11. `decimal.Parse(rate)` (🟡 Medium).** Parsing uses the server's culture. On a `de-DE` server, `"0.19"`
either fails or is read with a different meaning than intended. Any unexpected body (HTML error page,
empty string) throws `FormatException` and becomes a 500.
*Fix:* `decimal.TryParse(..., NumberStyles.Number, CultureInfo.InvariantCulture, out ...)`. Better, have the
tax API return JSON and deserialize it into a typed model, then validate the range.

**12. Rate vs amount (🟡 Medium).** The variable is called `rate`, but it is stored as `Tax`. If the
service returns a percentage, every order shows the wrong tax. *Fix:* confirm the contract. If it is a
rate, store `Tax = Math.Round(Total * rate, 2, MidpointRounding.ToEven)` (or whichever rounding rule
finance requires).

**13. Hard casts on the reader (🟡 Medium).** `(decimal)reader["Total"]` throws `InvalidCastException` for
`NULL` (`DBNull`) or when a column type changes (for example `int` → `bigint`). Looking columns up by name
on every row is also slower than using ordinals. *Fix:* use EF Core projections or
`reader.GetInt32(ordinal)` with null checks.

**14. Entities as the API contract (🟡 Medium).** Returning `List<Order>` leaks every column (internal
notes, cost price, foreign keys), ties the public API to the database schema, and can cause serialization
cycles or lazy-loading storms through navigation properties. The return type also makes it impossible to
return 400 or 404. *Fix:* use response DTOs and `ActionResult<T>`.

**15. Search by name (🟡 Medium).** Names are not unique, so two "John Smith"s see each other's orders.
That is a privacy problem as well as a correctness one. *Fix:* filter by `CustomerId` and keep name
search as a separate customer lookup.

**16–18. Low.**
- `SELECT *` pulls every column when only two are used, and breaks when columns are renamed or reordered.
- Mixing ADO.NET and EF Core means two configurations and two transaction models; pick one.
- `customer` has no required or length validation.
- There is no `CancellationToken`, so the work continues after the client disconnects.
- There is no logging.
- `[FromQuery]` and `[ProducesResponseType]` are missing, which makes the OpenAPI document vague.

### Rewritten version

The rewrite assumes the order has `Id`, `CustomerId`, `Total`, `Tax` and `CreatedAt`, and that the tax
service returns a tax **amount** for an order as plain text. Adjust if the contract differs (see finding 12).

```csharp
using System.Collections.Concurrent;
using System.ComponentModel.DataAnnotations;
using System.Globalization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Polly.CircuitBreaker;
using Polly.Timeout;

// ----- Contracts: only what clients may send / see -----------------------------------------------
public sealed record OrderResponse(int Id, int CustomerId, decimal Total, decimal Tax, DateTimeOffset CreatedAt);

public sealed record PagedResponse<T>(IReadOnlyList<T> Items, int Page, int PageSize, int TotalCount);

public sealed class CreateOrderRequest
{
    [Range(1, int.MaxValue)]
    public int CustomerId { get; init; }

    [Required, MinLength(1), MaxLength(100)]
    public List<OrderLineRequest> Lines { get; init; } = [];
}

public sealed class OrderLineRequest
{
    [Range(1, int.MaxValue)] public int ProductId { get; init; }
    [Range(1, 1000)] public int Quantity { get; init; }
}

// ----- Typed HTTP client for the tax service (IHttpClientFactory manages sockets and DNS) ----------
public interface ITaxClient
{
    Task<decimal> GetTaxAsync(int orderId, CancellationToken cancellationToken);
}

public sealed class TaxClient(HttpClient http) : ITaxClient
{
    public async Task<decimal> GetTaxAsync(int orderId, CancellationToken cancellationToken)
    {
        // orderId is an int, so it cannot alter the path; anything string-typed would be Uri.EscapeDataString'd.
        var body = await http.GetStringAsync($"tax/{orderId}", cancellationToken);

        if (!decimal.TryParse(body, NumberStyles.Number, CultureInfo.InvariantCulture, out var tax) || tax < 0)
        {
            throw new TaxServiceException($"Tax service returned an invalid value for order {orderId}.");
        }

        return tax;
    }
}

public sealed class TaxServiceException(string message) : Exception(message);

// ----- Controller ------------------------------------------------------------------------------------
[ApiController]
[Route("api/orders")]
[Authorize(Policy = "Orders")] // only staff allowed to work with orders
[Produces("application/json")]
public sealed class OrdersController(ShopDbContext db, ITaxClient taxClient, ILogger<OrdersController> logger)
    : ControllerBase
{
    private const int MaxPageSize = 100;
    private const int MaxParallelTaxCalls = 4;

    /// <summary>Orders for one customer, newest first, with tax from the tax service.</summary>
    [HttpGet("search")]
    [ProducesResponseType<PagedResponse<OrderResponse>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<PagedResponse<OrderResponse>>> Search(
        [FromQuery, Range(1, int.MaxValue)] int customerId,
        [FromQuery, Range(1, int.MaxValue)] int page = 1,
        [FromQuery, Range(1, MaxPageSize)] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        // Parameterised by EF Core: no SQL injection. Only the needed columns are read.
        var query = db.Orders.AsNoTracking().Where(o => o.CustomerId == customerId);

        var totalCount = await query.CountAsync(cancellationToken);
        var orders = await query
            .OrderByDescending(o => o.CreatedAt).ThenByDescending(o => o.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(o => new { o.Id, o.CustomerId, o.Total, o.CreatedAt })
            .ToListAsync(cancellationToken);

        // Bounded parallelism: fast, but never floods the tax service. (A batch endpoint would be better still,
        // and storing tax when the order is created would remove this call entirely.)
        var taxes = new ConcurrentDictionary<int, decimal>();
        try
        {
            await Parallel.ForEachAsync(
                orders,
                new ParallelOptions { MaxDegreeOfParallelism = MaxParallelTaxCalls, CancellationToken = cancellationToken },
                async (order, token) => taxes[order.Id] = await taxClient.GetTaxAsync(order.Id, token));
        }
        // Polly's TimeoutRejectedException / BrokenCircuitException come from AddStandardResilienceHandler().
        catch (Exception ex) when (ex is HttpRequestException or TaxServiceException
                                       or TimeoutRejectedException or BrokenCircuitException)
        {
            logger.LogWarning(ex, "Tax lookup failed for customer {CustomerId}", customerId);
            return Problem(
                statusCode: StatusCodes.Status503ServiceUnavailable,
                title: "Tax information is temporarily unavailable.",
                detail: "Try again in a moment.");
        }

        var items = orders
            .Select(o => new OrderResponse(o.Id, o.CustomerId, o.Total, taxes[o.Id], o.CreatedAt))
            .ToList();

        return Ok(new PagedResponse<OrderResponse>(items, page, pageSize, totalCount));
    }

    [HttpGet("{id:int}")]
    [ProducesResponseType<OrderResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<OrderResponse>> GetById(int id, CancellationToken cancellationToken)
    {
        var order = await db.Orders.AsNoTracking()
            .Where(o => o.Id == id)
            .Select(o => new OrderResponse(o.Id, o.CustomerId, o.Total, o.Tax, o.CreatedAt))
            .SingleOrDefaultAsync(cancellationToken);

        return order is null ? Problem(statusCode: StatusCodes.Status404NotFound, title: "Order not found.") : Ok(order);
    }

    [HttpPost]
    [Consumes("application/json")]
    [ProducesResponseType<OrderResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<OrderResponse>> Create(CreateOrderRequest request, CancellationToken cancellationToken)
    {
        // [ApiController] has already returned 400 if the request failed validation.
        if (!await db.Customers.AnyAsync(c => c.Id == request.CustomerId, cancellationToken))
        {
            ModelState.AddModelError(nameof(request.CustomerId), "Customer does not exist.");
            return ValidationProblem(ModelState);
        }

        // Prices come from the database, never from the client.
        var productIds = request.Lines.Select(l => l.ProductId).Distinct().ToList();
        var prices = await db.Products
            .Where(p => productIds.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, p => p.Price, cancellationToken);

        var unknown = productIds.Where(id => !prices.ContainsKey(id)).ToList();
        if (unknown.Count > 0)
        {
            ModelState.AddModelError(nameof(request.Lines), $"Unknown product(s): {string.Join(", ", unknown)}.");
            return ValidationProblem(ModelState);
        }

        var order = new Order
        {
            CustomerId = request.CustomerId,
            Total = request.Lines.Sum(l => prices[l.ProductId] * l.Quantity),
            CreatedAt = DateTimeOffset.UtcNow,
        };

        db.Orders.Add(order);
        await db.SaveChangesAsync(cancellationToken); // failures bubble up to the global handler -> logged 500

        order.Tax = await taxClient.GetTaxAsync(order.Id, cancellationToken); // stored once; reads never call out
        await db.SaveChangesAsync(cancellationToken);

        logger.LogInformation("Created order {OrderId} for customer {CustomerId}", order.Id, order.CustomerId);
        return CreatedAtAction(nameof(GetById), new { id = order.Id },
            new OrderResponse(order.Id, order.CustomerId, order.Total, order.Tax, order.CreatedAt));
    }
}
```

Registration in `Program.cs`:

```csharp
// Connection string from configuration (user-secrets locally, Key Vault / managed identity in Azure),
// using a least-privileged login, never `sa`.
builder.Services.AddDbContext<ShopDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("Shop"),
        sql => sql.EnableRetryOnFailure()));

builder.Services
    .AddHttpClient<ITaxClient, TaxClient>(client =>
    {
        client.BaseAddress = new Uri(builder.Configuration["TaxApi:BaseUrl"]!); // e.g. https://api.example.com/
        client.Timeout = TimeSpan.FromSeconds(10);
    })
    .AddStandardResilienceHandler(); // Microsoft.Extensions.Http.Resilience: retries, timeouts, circuit breaker

builder.Services.AddProblemDetails();
builder.Services.AddAuthorization(o => o.AddPolicy("Orders", p => p.RequireRole("OrderAgent")));

// ...
app.UseExceptionHandler(); // unhandled exceptions -> logged + 500 ProblemDetails, no stack traces to clients
```

What changed, mapped to the findings:

- **Findings 1, 13, 16, 17:** EF Core only. Queries are parameterised and project only the needed columns, so there is no hand-written SQL left.
- **Findings 2 and 9:** configuration plus dependency injection; no secrets in code.
- **Finding 3:** `[Authorize]` with a policy.
- **Findings 4 and 14:** typed results and correct status codes (`201` with `Location`, `400`, `404`, `503`), and errors are logged by a global handler.
- **Finding 5:** request DTO, with prices taken from the database.
- **Findings 6, 7, 8:** fully async, `IHttpClientFactory`, timeouts and resilience, bounded parallelism, `using` handled by EF.
- **Finding 10:** pagination with a maximum page size.
- **Findings 11 and 12:** invariant-culture `TryParse` with range validation; tax is stored at creation time.
- **Finding 15:** search by customer ID.
- **Finding 18:** cancellation tokens, validation attributes and logging.

---

## Sample 2: SQL Server report query

```sql
SELECT *
FROM Orders o, Customers c
WHERE o.CustomerId = c.Id
AND YEAR(o.OrderDate) = 2025
AND c.Name LIKE '%' + @name + '%'
AND o.Id NOT IN (SELECT OrderId FROM Refunds)
ORDER BY o.OrderDate DESC;
```

### Findings (most severe first)

| # | Severity | Problem |
|---|---|---|
| 1 | 🟠 High (wrong results) | `NOT IN` returns **no rows at all** if `Refunds.OrderId` contains a single `NULL` |
| 2 | 🟠 High (performance) | `YEAR(o.OrderDate) = 2025` is not sargable: it forces a scan of all 20M orders |
| 3 | 🟠 High (performance) | `LIKE '%' + @name + '%'` has a leading wildcard, so no index seek on `Name` is possible |
| 4 | 🟡 Medium | No pagination: a report "showing all 2025 orders" can return millions of rows and needs a huge sort |
| 5 | 🟡 Medium | `SELECT *`: duplicate `Id` columns, extra I/O, makes covering indexes impossible |
| 6 | 🟡 Medium | Missing supporting indexes (date range, customer → orders, refunds lookup) |
| 7 | 🔵 Low | `@name` wildcards are not escaped: `%` or `_` typed by a user changes the meaning |
| 8 | 🔵 Low | Old-style comma join: easy to create an accidental Cartesian product |
| 9 | 🔵 Low | `ORDER BY OrderDate` alone is non-deterministic for ties, so pages can repeat or skip rows |
| 10 | 🔵 Low | Possible implicit conversion if `@name` is `nvarchar` and `Name` is `varchar` (prevents seeks); parameter sniffing |

**1. `NOT IN` with NULLs.** `x NOT IN (1, 2, NULL)` evaluates to *unknown*, never *true*. One refund row
with `OrderId = NULL` (bad data, a refund not yet linked) silently empties the whole report. `NOT EXISTS`
is NULL-safe and compiles to an efficient anti semi join.

**2. Function on the column.** Wrapping `OrderDate` in `YEAR()` hides it from the optimizer, so SQL Server
evaluates the function for every one of the 20M rows. A half-open range,
`OrderDate >= '20250101' AND OrderDate < '20260101'`, is index-seekable. It is also correct for
`datetime`/`datetime2` values with a time part, unlike `BETWEEN ... '2025-12-31'`.

**3. Leading wildcard.** A B-tree index can only seek on a known prefix. Ways forward:

- If the business is happy with "starts with" search, `LIKE @name + '%'` is seekable.
- For word or word-prefix search, use a **full-text index** with `CONTAINS(c.Name, '"term*"')`.
- For true "contains anywhere", keep the scan but make it cheap. Scan a narrow index on
  `Customers(Name)`, which is far smaller than Orders, and let the optimizer seek into Orders by customer.
  An n-gram lookup table is the heavy-duty option.

**4. No paging.** Returning every matching 2025 order means a large memory grant for the sort, possible
tempdb spills, and a browser trying to render millions of rows. Use keyset pagination on
`(OrderDate, Id)`, which stays fast on deep pages, or `OFFSET/FETCH` for small offsets.

**5. `SELECT *`.** It returns two `Id` columns (confusing for client mappers), reads every column of both
tables, and means no index can ever "cover" the query.

### Rewritten query

```sql
-- @name   nvarchar(100)  - already escaped by the application: \ -> \\, % -> \%, _ -> \_  (bug 7)
-- @year   int            - e.g. 2025
-- Keyset pagination: pass NULLs for the first page, then the last row's OrderDate/Id for the next page.
DECLARE @from date = DATEFROMPARTS(@year, 1, 1);
DECLARE @to   date = DATEADD(year, 1, @from);

SELECT TOP (@pageSize)
       o.Id          AS OrderId,
       o.OrderDate,
       o.Total,
       c.Id          AS CustomerId,
       c.Name        AS CustomerName
FROM dbo.Orders AS o
INNER JOIN dbo.Customers AS c
        ON c.Id = o.CustomerId
WHERE o.OrderDate >= @from
  AND o.OrderDate <  @to                                        -- sargable date range
  AND c.Name LIKE N'%' + @name + N'%' ESCAPE N'\'               -- literal % and _ in user input
  AND NOT EXISTS (SELECT 1 FROM dbo.Refunds AS r WHERE r.OrderId = o.Id)   -- NULL-safe anti join
  AND (@lastOrderDate IS NULL
       OR o.OrderDate < @lastOrderDate
       OR (o.OrderDate = @lastOrderDate AND o.Id < @lastOrderId))         -- keyset paging
ORDER BY o.OrderDate DESC, o.Id DESC;                           -- deterministic order
```

If the "contains" search can become "starts with", replace that line with
`c.Name LIKE @name + N'%' ESCAPE N'\'`, which makes the customer lookup a seek.

### Indexes I would consider

```sql
-- 1. Main access path: date range in report order, covering the selected columns.
--    Serves the query without a sort, and is the best plan when @name matches many customers.
CREATE INDEX IX_Orders_OrderDate
    ON dbo.Orders (OrderDate DESC, Id DESC)
    INCLUDE (CustomerId, Total);

-- 2. When @name is selective: find the few matching customers, then seek their 2025 orders.
--    Also the index every Orders.CustomerId foreign key should have anyway.
CREATE INDEX IX_Orders_CustomerId_OrderDate
    ON dbo.Orders (CustomerId, OrderDate DESC)
    INCLUDE (Total);

-- 3. The refund check becomes a seek per order (UNIQUE if an order can be refunded at most once).
CREATE INDEX IX_Refunds_OrderId
    ON dbo.Refunds (OrderId);

-- 4. Narrow index on customer names: a cheap scan for '%term%', a seek for 'term%'.
CREATE INDEX IX_Customers_Name
    ON dbo.Customers (Name);

-- 5. Optional, for word / prefix search instead of arbitrary substrings (behaviour change - confirm first):
-- CREATE FULLTEXT CATALOG ftCustomers;
-- CREATE FULLTEXT INDEX ON dbo.Customers (Name) KEY INDEX PK_Customers ON ftCustomers;
```

**Further options at this size (20M rows and growing):**

- If the table mostly serves reports, a **nonclustered columnstore index** on `Orders` gives batch-mode
  scans and compression. Year-range reports typically become an order of magnitude faster.
- **Partitioning `Orders` by year** lets old years be switched out or archived, and lets the date filter
  eliminate partitions.
- If the same report is opened often, **pre-aggregate or cache it** instead of recomputing it on every
  page view.

**How I'd verify.** Compare `SET STATISTICS IO, TIME ON` output and the actual execution plans before and
after. The `Orders` scan (tens of thousands of logical reads) should become an index seek or a range scan
on `IX_Orders_OrderDate`, and the explicit Sort operator should disappear. I'd also check for implicit
conversions (finding 10): make the type of `@name` match the `Name` column. For a report with very
different search terms, `OPTION (RECOMPILE)` is a reasonable guard against a plan compiled for a very
selective name being reused for `'a'`.
