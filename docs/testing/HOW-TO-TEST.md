# How to test

1. Open http://127.0.0.1:3188/en/login on this computer.
2. Password for every login: the value of `DEV_SEED_PASSWORD` in `E:\AJIX-Local-Auth-QA-20261224\.env.local`.
3. Write what you find in `MY-TEST-SHEET.csv` (opens in Excel).

| Login | Email |
| --- | --- |
| Super Admin (asks you to scan a code with an authenticator app the first time) | superadmin@ajix.test |
| Organization owner | owner@desertpearl.test |
| Manager | manager@desertpearl.test |
| Employee | employee@desertpearl.test |
| New customer on trial | owner@bright-smile.test |
| Expired customer | owner@sunrise-travel.test |
| Cancelled customer | owner@pearl-coast.test |

Customer invoices are new: see [how they work](CUSTOMER-INVOICES.md).

Use a private browser window for each login, so that you can keep several open together.
Everything here is made-up data in the local test copy. You can change or delete anything.
