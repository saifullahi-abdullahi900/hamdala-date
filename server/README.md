# Hamdala Date — Express backend

This folder contains a minimal Express server for Hamdala Date. It saves customer names and email addresses for later notifications, then sends the customer a notification email with Nodemailer.

Quick start

1. Install dependencies

```bash
cd server
npm install
```

2. Run the server

```bash
npm run dev
```

Endpoints

- `POST /place-order` — accepts JSON `{ "name": "Customer Name", "email": "you@example.com" }`, saves the customer, and sends a notification email

Email setup

Copy `.env.example` to `.env`, then add your real database and SMTP settings. Keep `.env` private and never commit it.

```bash
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your_email@example.com
SMTP_PASS=your_email_password_or_app_password
EMAIL_FROM="Hamdala Date <your_email@example.com>"
```

For Gmail, use an app password instead of your normal account password.

Next steps

- Add a dedicated newsletter/notifications table if you want to separate subscribers from customers
- Add authentication for admin endpoints
