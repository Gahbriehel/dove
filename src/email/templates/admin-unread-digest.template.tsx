import * as React from 'react';
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from '@react-email/components';

export interface AdminUnreadDigestEmailProps {
  recipientFirstName: string;
  unreadCount: number;
  loginUrl: string;
  churchName?: string;
}

/**
 * Daily reminder for admin users with unread in-app notifications.
 * Deliberately carries only the count: no item list and no member data.
 */
export const AdminUnreadDigestEmail = ({
  recipientFirstName = 'there',
  unreadCount = 1,
  loginUrl = '',
  churchName = 'Dove Platform',
}: AdminUnreadDigestEmailProps) => {
  const noun = unreadCount === 1 ? 'notification' : 'notifications';

  return (
    <Html>
      <Head />
      <Preview>
        You have {String(unreadCount)} unread {noun} on {churchName}
      </Preview>
      <Body style={main}>
        <Container style={container}>
          <Section style={headerSection}>
            <Text style={categoryBadge}>{churchName.toUpperCase()}</Text>
            <Heading style={heading}>Unread notifications</Heading>
          </Section>

          <Text style={paragraph}>
            Hello <strong>{recipientFirstName}</strong>,
          </Text>
          <Text style={paragraph}>
            You have <strong>{unreadCount}</strong> unread {noun} waiting for
            you in the {churchName} admin portal.
          </Text>

          <Section style={ctaSection}>
            <Link href={loginUrl} style={ctaButton}>
              Log in to view
            </Link>
          </Section>

          <Hr style={hr} />

          <Text style={footer}>
            This is an automated daily reminder from {churchName}. It is sent at
            most once a day while you have unread notifications.
          </Text>
        </Container>
      </Body>
    </Html>
  );
};

const main = {
  backgroundColor: '#f8fafc',
  fontFamily:
    '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Ubuntu,sans-serif',
  padding: '40px 0',
};

const container = {
  backgroundColor: '#ffffff',
  margin: '0 auto',
  padding: '36px',
  borderRadius: '12px',
  border: '1px solid #e2e8f0',
  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
  maxWidth: '560px',
};

const headerSection = {
  marginBottom: '24px',
};

const categoryBadge = {
  fontSize: '11px',
  fontWeight: '700',
  letterSpacing: '1px',
  color: '#2563eb',
  margin: '0 0 6px 0',
};

const heading = {
  fontSize: '24px',
  fontWeight: '700',
  color: '#0f172a',
  margin: '0',
  lineHeight: '1.25',
};

const paragraph = {
  margin: '0 0 16px',
  fontSize: '15px',
  lineHeight: '1.5',
  color: '#334155',
};

const ctaSection = {
  textAlign: 'center' as const,
  margin: '24px 0',
};

const ctaButton = {
  display: 'inline-block',
  backgroundColor: '#2563eb',
  color: '#ffffff',
  padding: '12px 24px',
  borderRadius: '6px',
  fontSize: '15px',
  fontWeight: '700',
  textDecoration: 'none',
  textAlign: 'center' as const,
};

const hr = {
  borderColor: '#e2e8f0',
  margin: '28px 0 20px 0',
};

const footer = {
  color: '#94a3b8',
  fontSize: '12px',
  textAlign: 'center' as const,
  lineHeight: '1.5',
  margin: '0',
};

export default AdminUnreadDigestEmail;
