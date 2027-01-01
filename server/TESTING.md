# Manual test checklist

Run the server and frontend locally, then record pass/fail and a screenshot for each test in the project report.

| Area | Test | Expected result |
| --- | --- | --- |
| Registration | Register with valid data | User and fictional savings account are created. |
| Registration | Duplicate email/username | API rejects it with a clear error. |
| Login | Invalid password | Session is not created. |
| Password reset | Request OTP for registered email | Page shows the local temp folder and request ID; matching JSON file contains a six-digit OTP. |
| Password reset | Submit correct OTP and strong new password | Password changes once, OTP file is removed, and replay is rejected. |
| Password reset | Wrong, expired or replaced OTP | Password stays unchanged; wrong attempts are limited and a replacement invalidates the earlier challenge. |
| OTP delivery | Request transfer OTP or resend | A separate temp file is created; resend removes the previous file. API responses and console do not contain the OTP. |
| OTP cleanup | Let a file expire or restart the server after expiry | Expired files disappear; current files remain available. |
| Transfer | Valid recipient and correct OTP | Balances and debit/credit ledger rows update once. |
| Transfer | Wrong OTP / expired OTP | No balance or ledger change; attempts are limited. |
| Transfer | Reuse idempotency key | Same completed result is returned; no duplicate transfer. |
| Account blocking | Admin blocks account | Transfer and bill payment from it are rejected. |
| Beneficiaries | Add, edit, delete | Only the signed-in user's saved beneficiary changes. |
| Bill payment | Valid demo bill | One debit, bill history entry and updated fictional balance appear. |
| Support | Submit ticket | User sees ticket; admin can change its status. |
| Admin | Normal user opens admin API/page | Access is denied. |
| Reports | Filter/export activity | CSV and on-screen figures match the signed-in user's ledger. |
