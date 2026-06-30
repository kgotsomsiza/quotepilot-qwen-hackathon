# QuotePilot Sample Upload Kit

Use these fictional files to test Business Setup without using private business data.

## Files

- `brightbridge-business-profile.md` - upload this in **Business Setup** under **Business Profile**.
- `brightbridge-price-book.csv` - upload this in **Business Setup** under **Price Book**.
- `test-customer-emails.md` - copy these messages into Gmail, manual intake, or another source to test the workflow.

## Suggested Test Flow

1. Open QuotePilot at `http://localhost:3000`.
2. Go to **Business Setup**.
3. Upload `brightbridge-business-profile.md`, then review and save the normalized profile.
4. Upload `brightbridge-price-book.csv`, then review the parsed services, confidence score, and setup gaps.
5. Send or paste the messages from `test-customer-emails.md` one at a time.
6. Confirm QuotePilot separates service requests from unrelated mail, drafts prices from the price book, asks for missing details, and avoids unsupported promises such as phone calls when no phone number is provided.

All prices are fictional South African Rand examples for hackathon testing.
