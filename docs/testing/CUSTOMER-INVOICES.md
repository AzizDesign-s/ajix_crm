# Invoices for your own customers

Local test copy only (branch `testing`). These are the invoices an organization sends to its own customers. Invoices from AJIX to an organization stay under Billing.

## How it works

1. The customer accepts a quotation. Open it and choose **Create invoice**. The lines and prices are copied. You can also start one from **Invoices**, a company, a contact or a deal.
2. Check the draft and choose **Issue invoice**. It gets a number such as INV-2026-00001 and can no longer be edited.
3. Download the PDF in English or Arabic, in one of four designs, and send it to the customer yourself.
4. When money arrives, choose **Record payment**. Part payments are allowed. The invoice shows what is still due.
5. After the due date an unpaid invoice shows as **Overdue**, and its owner gets a notice when the scheduled job runs.

## Who can do what

It follows the Quotations module and the quotation permissions. No role or package was changed.

| | Employee | Manager and admin |
| --- | --- | --- |
| See invoices | Own (same scope as quotations) | Same scope as their quotations |
| Create and edit a draft | Yes | Yes |
| Issue | Only from an accepted quotation, same customer and currency, not above the accepted total | Yes |
| Record or remove a payment | No | Yes |
| Cancel an issued invoice | No | Yes, after its payments are removed |
| Invoice settings (number start, days to pay, how to pay, terms) | No | Admin |

## Limits

- The CRM only records payments. There is no online payment.
- The CRM does not email the invoice.
- No credit notes or refunds. A wrong invoice is cancelled with a reason and keeps its number.
- One active invoice for each quotation, so no split or deposit invoices from one quotation.
- Currencies are never added together.
- The document is titled "Invoice". Whether it meets the tax invoice rules of your country has not been checked; ask your accountant before real use.
- Bank details are empty until an admin enters them under Invoice settings.
- The top search finds the Invoices page, not single invoices. Search inside the list for a number or subject.
- Migration `20260101013500_sales_invoices.sql` is only on local databases. Until it is approved for the hosted database, the Invoices page there cannot load data.
