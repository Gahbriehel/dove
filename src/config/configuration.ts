export default () => ({
  port: parseInt(process.env.PORT || '3000', 10),
  environment: process.env.NODE_ENV || 'development',
  loginUrl: process.env.LOGIN_URL || 'http://localhost:3000/login',
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  profileUrl: process.env.PROFILE_URL,
  resend: {
    apiKey: process.env.RESEND_API_KEY,
    webhookSecret: process.env.RESEND_WEBHOOK_SECRET,
    from: process.env.EMAIL_FROM || 'onboarding@resend.dev',
  },
  database: {
    url: process.env.DATABASE_URL,
  },
  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '1d',
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    // Member (PWA) sessions slide: each GET /profile/me issues a new token,
    // so this is how long a member can stay away before re-entering their PIN.
    memberExpiresIn: process.env.MEMBER_JWT_EXPIRES_IN || '30d',
  },
  superAdmin: {
    email: process.env.SUPER_ADMIN_EMAIL || 'superadmin@church.org',
    password: process.env.SUPER_ADMIN_PASSWORD || 'SuperAdmin123!',
  },
  push: {
    vapidPublicKey: process.env.VAPID_PUBLIC_KEY,
    vapidPrivateKey: process.env.VAPID_PRIVATE_KEY,
    vapidSubject: process.env.VAPID_SUBJECT || 'mailto:info@abwog.org',
    cronSecret: process.env.CRON_SECRET,
    timezone: process.env.PUSH_TIMEZONE || 'Africa/Lagos',
  },
  adminNotifications: {
    digestHour: parseInt(process.env.ADMIN_DIGEST_HOUR || '18', 10),
    birthdayDigestHour: parseInt(
      process.env.ADMIN_BIRTHDAY_DIGEST_HOUR || '7',
      10,
    ),
  },
});
