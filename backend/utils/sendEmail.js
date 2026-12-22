import nodemailer from "nodemailer";
import config from "../config/env.js";

const sendEmail = async (options) => {
  // If SMTP config is provided, send real email, otherwise print email details to console for development
  if (config.smtp.enabled) {
    const transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: false, // true for 465, false for other ports
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass,
      },
    });

    const message = {
      from: `${config.smtp.fromName} <${config.smtp.fromEmail}>`,
      to: options.email,
      subject: options.subject,
      text: options.message,
      html: options.html,
    };

    const info = await transporter.sendMail(message);
    console.log("Email sent: %s", info.messageId);
  } else {
    console.log("\n========================================");
    console.log("[DEVELOPMENT EMAIL MOCK]");
    console.log(`To: ${options.email}`);
    console.log(`Subject: ${options.subject}`);
    console.log(`Message: ${options.message}`);
    console.log("========================================\n");
  }
};

export default sendEmail;
