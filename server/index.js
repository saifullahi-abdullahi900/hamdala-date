const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");
const dotenv = require("dotenv");
const nodemailer = require("nodemailer");
const { Pool } = require("pg");
const { body, matchedData, validationResult } = require("express-validator");

dotenv.config();

const app = express();
// Enable trusting reverse proxies (Heroku, AWS, Nginx, Cloudflare, etc.)
// This is critical for express-rate-limit to retrieve the real client IP.
app.set("trust proxy", 1);

const PORT = process.env.PORT || 5000;
const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
});

const orderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many order attempts. Please try again later.",
  },
});

const customerValidators = [
  body("name")
    .trim()
    .notEmpty()
    .withMessage("Name is required")
    .isLength({ min: 2, max: 80 })
    .withMessage("Name must be between 2 and 80 characters")
    .matches(/^[a-zA-Z\s'.-]+$/)
    .withMessage("Name can only contain letters, spaces, apostrophes, periods, and hyphens"),
  body("email")
    .trim()
    .notEmpty()
    .withMessage("Email is required")
    .isEmail()
    .withMessage("Please provide a valid email address")
    .normalizeEmail()
    .isLength({ max: 254 })
    .withMessage("Email is too long"),
];

function validateCustomer(req, res, next) {
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: "Please check the submitted customer information",
      errors: errors.array().map((error) => ({
        field: error.path,
        message: error.msg,
      })),
    });
  }

  req.customer = matchedData(req, { locations: ["body"] });
  next();
}

app.disable("x-powered-by");
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "script-src": ["'self'", "'unsafe-inline'"],
        "script-src-attr": ["'unsafe-inline'"],
        "upgrade-insecure-requests": null,
      },
    },
  }),
);
app.use(generalLimiter);
// Serve static files (images, CSS, etc) from the workspace root 'public' folder
app.use(express.static(path.join(__dirname, "..", "public")));
app.use(express.json());

const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT,
});

const mailTransporter = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: SMTP_PORT,
      secure: process.env.SMTP_SECURE === "true",
      auth:
        process.env.SMTP_USER && process.env.SMTP_PASS
          ? {
              user: process.env.SMTP_USER,
              pass: process.env.SMTP_PASS,
            }
          : undefined,
    })
  : null;

const mailFrom =
  process.env.EMAIL_FROM ||
  process.env.SMTP_USER ||
  "Hamdala Date <no-reply@hamdaladate.local>";

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildCustomerNotification(customer) {
  return {
    subject: "Welcome to Hamdala Date",
    text: `Hello ${customer.name},

Thank you for contacting Hamdala Date. We saved your email address and will use it to send you updates, offers, and future notifications.

Hamdala Date`,
    html: `
      <div style="font-family:Arial,sans-serif;color:#3e2723;line-height:1.6;">
        <h2 style="color:#7a4f01;">Welcome to Hamdala Date, ${escapeHtml(
          customer.name,
        )}.</h2>
        <p>Thank you for contacting us. We saved your email address and will use it to send you updates, offers, and future notifications.</p>
        <p style="margin-top:20px;">Hamdala Date</p>
      </div>`,
  };
}

async function sendMail(to, subject, text, html) {
  if (!mailTransporter) {
    throw new Error("SMTP is not configured");
  }

  return mailTransporter.sendMail({
    from: mailFrom,
    to,
    subject,
    text,
    html,
  });
}

async function sendCustomerNotification(customer) {
  if (!mailTransporter) {
    console.warn(
      "Customer notification email skipped: SMTP_HOST is not configured.",
    );
    return { sent: false, reason: "SMTP is not configured" };
  }

  const message = buildCustomerNotification(customer);

  await sendMail(customer.email, message.subject, message.text, message.html);

  return { sent: true };
}

app.get("/", (req, res) => {
  const indexPath = path.join(__dirname, "..", "public", "index.html");
  res.sendFile(indexPath);
});

app.get("/order", (req, res) => {
  const indexPath = path.join(__dirname, "..", "public", "order.html");
  res.sendFile(indexPath);
});

app.post("/place-order", orderLimiter, customerValidators, validateCustomer, async (req, res) => {
  const { name, email } = req.customer;

  try {
    const query =
      "INSERT INTO customers (name, email) VALUES ($1, $2) RETURNING id";
    const values = [name, email];
    const result = await pool.query(query, values);
    let emailResult;

    try {
      emailResult = await sendCustomerNotification({
        name,
        email,
      });
    } catch (emailError) {
      console.error("Error sending customer notification email:", emailError);
      emailResult = {
        sent: false,
        reason: "Failed to send customer notification email",
      };
    }

    res.json({
      success: true,
      message: "Customer email saved successfully",
      customerId: result.rows[0].id,
      notificationEmailSent: emailResult.sent,
      notificationEmailMessage: emailResult.reason,
    });
  } catch (error) {
    console.error("Error saving customer email:", error);
    res
      .status(500)
      .json({ success: false, message: "Failed to save customer email" });
  }
});

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
