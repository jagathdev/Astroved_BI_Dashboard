import nodemailer from 'nodemailer';

// Configure transporter
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: parseInt(process.env.SMTP_PORT) || 587,
  secure: process.env.SMTP_SECURE === 'true', // true for 465, false for other ports
  auth: {
    user: process.env.SMTP_USER, // e.g. your_email@gmail.com
    pass: process.env.SMTP_PASS, // e.g. app password
  },
});

// ============================================================================
// THIS TEMPLATE IS ONLY FOR AUTOMATIC REPORT SCHEDULER
// THIS IS NOT FOR HTML TEMPLATE
// ============================================================================
export default transporter;

